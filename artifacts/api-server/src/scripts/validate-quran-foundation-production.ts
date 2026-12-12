import { createServerClient } from "@quranjs/api/server";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PRODUCTION_GATEWAY_URL = "https://apis.quran.foundation";
const PRODUCTION_OAUTH_URL = "https://oauth2.quran.foundation";
const MADINAH_MUSHAF_ID = 1;
const EXPECTED_CHAPTERS = 114;
const EXPECTED_JUZS = 30;
const EXPECTED_PAGES = 604;
const EXPECTED_AYAHS = 6_236;
const PAGE_LOOKUP_CONCURRENCY = 3;
const PAGE_LOOKUP_MAX_ATTEMPTS = 4;
const TRANSIENT_HTTP_STATUSES = new Set([429, 500, 502, 503, 504]);
const MAX_RETRY_AFTER_MS = 5 * 60 * 1_000;

type LocalSurah = {
  id: number;
  name: string;
  arabic: string;
  verses: number;
  pageStart: number;
  pageEnd: number;
  translation: string;
};

type LocalJuz = {
  number: number;
  endSurahId: number;
  endAyah: number;
  firstVerseId: number;
  lastVerseId: number;
  verseCount: number;
};

type ApiChapter = {
  id: number;
  nameSimple: string;
  nameArabic: string;
  versesCount: number;
};

type ApiJuz = {
  juzNumber: number;
  firstVerseId: number;
  lastVerseId: number;
  versesCount: number;
  verseMapping: Record<string, string>;
};

type PageBoundary = {
  pageNumber: number;
  firstVerseKey: string;
  lastVerseKey: string;
};

type SafeFailure = {
  operation: string;
  httpStatus?: number;
  errorType: string;
};

type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: SafeFailure };

type PageLookupResult =
  | {
      pageNumber: number;
      ok: true;
      attempts: number;
      firstVerseKey: string;
      lastVerseKey: string;
    }
  | {
      pageNumber: number;
      ok: false;
      attempts: number;
      httpStatus?: number;
      errorType?: string;
      notAttempted?: boolean;
    };

type LocalPageRange = PageBoundary;
type VerseRange = { startAyah: number; endAyah: number };

const workspaceRoot = fileURLToPath(new URL("../../../../", import.meta.url));
let sharedRateLimitUntil = 0;

function errorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;

  const candidate = error as {
    status?: unknown;
    statusCode?: unknown;
    response?: { status?: unknown };
  };
  for (const value of [candidate.status, candidate.statusCode, candidate.response?.status]) {
    if (typeof value === "number" && Number.isInteger(value)) return value;
  }
  return undefined;
}

function safeFailure(operation: string, error: unknown): SafeFailure {
  const status = errorStatus(error);
  return {
    operation,
    ...(status === undefined ? {} : { httpStatus: status }),
    errorType: error instanceof Error ? error.name : typeof error,
  };
}

async function capture<T>(operation: string, request: () => Promise<T>): Promise<ApiResult<T>> {
  try {
    return { ok: true, data: await request() };
  } catch (error) {
    return { ok: false, error: safeFailure(operation, error) };
  }
}

async function readJson<T>(relativePath: string): Promise<T> {
  const fullPath = path.join(workspaceRoot, relativePath);
  const source = await readFile(fullPath, "utf8");
  return JSON.parse(source) as T;
}

function buildSurahIndexes(surahs: LocalSurah[]) {
  const surahById = new Map(surahs.map((surah) => [surah.id, surah]));
  const ordinalBeforeSurah = new Map<number, number>();
  let totalAyahs = 0;

  for (const surah of [...surahs].sort((a, b) => a.id - b.id)) {
    ordinalBeforeSurah.set(surah.id, totalAyahs);
    totalAyahs += surah.verses;
  }

  return { surahById, ordinalBeforeSurah, totalAyahs };
}

function verseOrdinal(
  surahId: number,
  ayah: number,
  surahById: Map<number, LocalSurah>,
  ordinalBeforeSurah: Map<number, number>,
): number | undefined {
  const surah = surahById.get(surahId);
  const before = ordinalBeforeSurah.get(surahId);
  if (!surah || before === undefined || ayah < 1 || ayah > surah.verses) return undefined;
  return before + ayah;
}

function parseVerseKey(
  key: string,
  surahById: Map<number, LocalSurah>,
  ordinalBeforeSurah: Map<number, number>,
): { surahId: number; ayah: number; ordinal: number } | undefined {
  const match = /^(\d+):(\d+)$/.exec(key);
  if (!match) return undefined;

  const surahId = Number(match[1]);
  const ayah = Number(match[2]);
  const ordinal = verseOrdinal(surahId, ayah, surahById, ordinalBeforeSurah);
  return ordinal === undefined ? undefined : { surahId, ayah, ordinal };
}

function asVerseKey(surahId: number, ayah: number): string {
  return `${surahId}:${ayah}`;
}

function getLocalPageRanges(
  pageStarts: [number, number][],
  surahById: Map<number, LocalSurah>,
): LocalPageRange[] {
  return pageStarts.map(([startSurahId, startAyah], index) => {
    let endSurahId: number;
    let endAyah: number;

    if (index + 1 < pageStarts.length) {
      const [nextSurahId, nextAyah] = pageStarts[index + 1];
      if (nextAyah > 1) {
        endSurahId = nextSurahId;
        endAyah = nextAyah - 1;
      } else {
        endSurahId = nextSurahId - 1;
        endAyah = surahById.get(endSurahId)?.verses ?? 0;
      }
    } else {
      endSurahId = EXPECTED_CHAPTERS;
      endAyah = surahById.get(EXPECTED_CHAPTERS)?.verses ?? 0;
    }

    return {
      pageNumber: index + 1,
      firstVerseKey: asVerseKey(startSurahId, startAyah),
      lastVerseKey: asVerseKey(endSurahId, endAyah),
    };
  });
}

function getLocalPageNumber(
  surahId: number,
  ayah: number,
  pageStarts: [number, number][],
): number {
  let low = 0;
  let high = pageStarts.length - 1;
  let answer = 0;

  while (low <= high) {
    const middle = (low + high) >> 1;
    const [pageSurahId, pageAyah] = pageStarts[middle];
    if (pageSurahId < surahId || (pageSurahId === surahId && pageAyah <= ayah)) {
      answer = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }

  return answer + 1;
}

function normalizeName(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[\p{P}\p{S}\p{Z}\s]+/gu, "");
}

function compareChapters(
  localSurahs: LocalSurah[],
  apiChapters: ApiChapter[],
) {
  const apiById = new Map(apiChapters.map((chapter) => [Number(chapter.id), chapter]));
  const localIds = new Set(localSurahs.map((surah) => surah.id));
  const mismatches: Array<Record<string, unknown>> = [];
  const nameFormattingDifferences: Array<Record<string, unknown>> = [];
  const missingApiIds: number[] = [];
  let matchingRecords = 0;

  for (const surah of localSurahs) {
    const chapter = apiById.get(surah.id);
    if (!chapter) {
      missingApiIds.push(surah.id);
      continue;
    }

    const recordMismatches: Array<Record<string, unknown>> = [];
    let hasFormattingOnlyNameDifference = false;

    if (chapter.versesCount !== surah.verses) {
      recordMismatches.push({
        field: "versesCount",
        local: surah.verses,
        api: chapter.versesCount,
      });
    }

    for (const [field, localValue, apiValue] of [
      ["name", surah.name, chapter.nameSimple],
      ["arabic", surah.arabic, chapter.nameArabic],
    ] as const) {
      if (localValue === apiValue) continue;
      if (normalizeName(localValue) === normalizeName(apiValue)) {
        nameFormattingDifferences.push({
          surahId: surah.id,
          field,
          local: localValue,
          api: apiValue,
        });
        hasFormattingOnlyNameDifference = true;
      } else {
        recordMismatches.push({
          field,
          local: localValue,
          api: apiValue,
        });
      }
    }

    if (recordMismatches.length > 0) {
      mismatches.push({ surahId: surah.id, differences: recordMismatches });
    } else if (!hasFormattingOnlyNameDifference) {
      matchingRecords += 1;
    }
  }

  const extraApiIds = apiChapters
    .map((chapter) => Number(chapter.id))
    .filter((id) => !localIds.has(id))
    .sort((a, b) => a - b);

  return {
    localRecords: localSurahs.length,
    apiRecords: apiChapters.length,
    matchingRecords,
    missingApiIds,
    extraApiIds,
    mismatches,
    nameFormattingDifferences,
  };
}

function formatRange(range: VerseRange): string {
  return `${range.startAyah}-${range.endAyah}`;
}

function parseRange(value: unknown): VerseRange | undefined {
  const match = /^\\s*(\\d+)(?:\\s*-\\s*(\\d+))?\\s*$/.exec(String(value));
  if (!match) return undefined;

  const startAyah = Number(match[1]);
  const endAyah = Number(match[2] ?? match[1]);
  if (startAyah < 1 || endAyah < startAyah) return undefined;
  return { startAyah, endAyah };
}

function deriveLocalJuzMappings(
  localJuzs: LocalJuz[],
  surahById: Map<number, LocalSurah>,
): Map<number, Record<string, string>> {
  const sortedJuzs = [...localJuzs].sort((a, b) => a.number - b.number);
  const result = new Map<number, Record<string, string>>();

  for (let index = 0; index < sortedJuzs.length; index += 1) {
    const juz = sortedJuzs[index];
    let startSurahId = 1;
    let startAyah = 1;

    if (index > 0) {
      const previous = sortedJuzs[index - 1];
      const previousSurah = surahById.get(previous.endSurahId);
      if (!previousSurah) continue;

      if (previous.endAyah < previousSurah.verses) {
        startSurahId = previous.endSurahId;
        startAyah = previous.endAyah + 1;
      } else {
        startSurahId = previous.endSurahId + 1;
      }
    }

    const endSurah = surahById.get(juz.endSurahId);
    if (!endSurah || startSurahId > juz.endSurahId || juz.endAyah > endSurah.verses) continue;

    const mapping: Record<string, string> = {};
    for (let surahId = startSurahId; surahId <= juz.endSurahId; surahId += 1) {
      const surah = surahById.get(surahId);
      if (!surah) continue;
      mapping[String(surahId)] = formatRange({
        startAyah: surahId === startSurahId ? startAyah : 1,
        endAyah: surahId === juz.endSurahId ? juz.endAyah : surah.verses,
      });
    }
    result.set(juz.number, mapping);
  }

  return result;
}

function compareJuzs(
  localJuzs: LocalJuz[],
  apiJuzs: ApiJuz[],
  localMappings: Map<number, Record<string, string>>,
) {
  const apiByNumber = new Map(apiJuzs.map((juz) => [Number(juz.juzNumber), juz]));
  const localNumbers = new Set(localJuzs.map((juz) => juz.number));
  const missingApiNumbers: number[] = [];
  const mismatches: Array<Record<string, unknown>> = [];
  let matchingRecords = 0;

  for (const local of localJuzs) {
    const api = apiByNumber.get(local.number);
    if (!api) {
      missingApiNumbers.push(local.number);
      continue;
    }

    const differences: Array<Record<string, unknown>> = [];
    for (const [field, localValue, apiValue] of [
      ["firstVerseId", local.firstVerseId, api.firstVerseId],
      ["lastVerseId", local.lastVerseId, api.lastVerseId],
      ["verseCount", local.verseCount, api.versesCount],
    ] as const) {
      if (localValue !== apiValue) differences.push({ field, local: localValue, api: apiValue });
    }

    const expectedMapping = localMappings.get(local.number) ?? {};
    const apiMapping = api.verseMapping ?? {};
    const chapterIds = [...new Set([...Object.keys(expectedMapping), ...Object.keys(apiMapping)])]
      .sort((a, b) => Number(a) - Number(b));
    const mappingDifferences: Array<Record<string, unknown>> = [];

    for (const chapterId of chapterIds) {
      const expectedRange = parseRange(expectedMapping[chapterId]);
      const actualRange = parseRange(apiMapping[chapterId]);
      if (
        !expectedRange
        || !actualRange
        || expectedRange.startAyah !== actualRange.startAyah
        || expectedRange.endAyah !== actualRange.endAyah
      ) {
        mappingDifferences.push({
          chapterId: Number(chapterId),
          local: expectedMapping[chapterId] ?? null,
          api: apiMapping[chapterId] ?? null,
        });
      }
    }

    if (mappingDifferences.length > 0) {
      differences.push({ field: "verseMapping", differences: mappingDifferences });
    }

    if (differences.length > 0) {
      mismatches.push({ juzNumber: local.number, differences });
    } else {
      matchingRecords += 1;
    }
  }

  const extraApiNumbers = apiJuzs
    .map((juz) => Number(juz.juzNumber))
    .filter((number) => !localNumbers.has(number))
    .sort((a, b) => a - b);

  return {
    localRecords: localJuzs.length,
    apiRecords: apiJuzs.length,
    matchingRecords,
    missingApiNumbers,
    extraApiNumbers,
    mismatches,
  };
}

function collectAnomalyRanges(
  counts: Map<number, Uint8Array>,
  surahs: LocalSurah[],
  anomalyCount: number,
): Array<{ surahId: number; startAyah: number; endAyah: number }> {
  const ranges: Array<{ surahId: number; startAyah: number; endAyah: number }> = [];

  for (const surah of surahs) {
    const verseCounts = counts.get(surah.id);
    if (!verseCounts) continue;
    let start = 0;

    for (let ayah = 1; ayah <= surah.verses + 1; ayah += 1) {
      const isAnomaly = ayah <= surah.verses && verseCounts[ayah] !== 1;
      if (isAnomaly && start === 0) start = ayah;
      if (!isAnomaly && start !== 0) {
        ranges.push({ surahId: surah.id, startAyah: start, endAyah: ayah - 1 });
        start = 0;
      }
    }
  }

  return ranges.slice(0, Math.min(ranges.length, Math.max(anomalyCount, 200)));
}

function checkJuzCoverage(juzs: ApiJuz[], surahs: LocalSurah[]) {
  const surahById = new Map(surahs.map((surah) => [surah.id, surah]));
  const counts = new Map(surahs.map((surah) => [surah.id, new Uint8Array(surah.verses + 1)]));
  const malformedMappings: Array<Record<string, unknown>> = [];

  for (const juz of juzs) {
    for (const [chapterKey, rawRange] of Object.entries(juz.verseMapping ?? {})) {
      const surahId = Number(chapterKey);
      const surah = surahById.get(surahId);
      const range = parseRange(rawRange);
      if (
        !surah
        || !range
        || range.startAyah < 1
        || range.endAyah > (surah?.verses ?? 0)
      ) {
        malformedMappings.push({ juzNumber: juz.juzNumber, chapterId: surahId, range: String(rawRange) });
        continue;
      }

      const verseCounts = counts.get(surahId);
      if (!verseCounts) continue;
      for (let ayah = range.startAyah; ayah <= range.endAyah; ayah += 1) {
        verseCounts[ayah] = Math.min(255, verseCounts[ayah] + 1);
      }
    }
  }

  let uniqueCoveredAyahs = 0;
  let uncoveredAyahs = 0;
  let overlappingAyahs = 0;
  for (const surah of surahs) {
    const verseCounts = counts.get(surah.id);
    if (!verseCounts) continue;
    for (let ayah = 1; ayah <= surah.verses; ayah += 1) {
      if (verseCounts[ayah] === 1) uniqueCoveredAyahs += 1;
      else if (verseCounts[ayah] === 0) uncoveredAyahs += 1;
      else overlappingAyahs += 1;
    }
  }

  const anomalyCount = uncoveredAyahs + overlappingAyahs;
  return {
    expectedAyahs: surahs.reduce((sum, surah) => sum + surah.verses, 0),
    uniqueCoveredAyahs,
    uncoveredAyahs,
    overlappingAyahs,
    complete: anomalyCount === 0 && malformedMappings.length === 0,
    anomalyRanges: collectAnomalyRanges(counts, surahs, anomalyCount),
    malformedMappings,
  };
}

function checkPageCoverage(
  boundaries: PageBoundary[],
  surahs: LocalSurah[],
  expectedPageCount: number,
) {
  const indexes = buildSurahIndexes(surahs);
  const sorted = [...boundaries].sort((a, b) => a.pageNumber - b.pageNumber);
  const counts = new Map(surahs.map((surah) => [surah.id, new Uint8Array(surah.verses + 1)]));
  const boundaryErrors: Array<Record<string, unknown>> = [];
  const validRows: Array<{ pageNumber: number; firstOrdinal: number; lastOrdinal: number }> = [];

  for (const boundary of sorted) {
    const first = parseVerseKey(boundary.firstVerseKey, indexes.surahById, indexes.ordinalBeforeSurah);
    const last = parseVerseKey(boundary.lastVerseKey, indexes.surahById, indexes.ordinalBeforeSurah);
    if (!first || !last || first.ordinal > last.ordinal) {
      boundaryErrors.push({
        pageNumber: boundary.pageNumber,
        firstVerseKey: boundary.firstVerseKey,
        lastVerseKey: boundary.lastVerseKey,
        issue: "Invalid or reversed verse boundary",
      });
      continue;
    }

    validRows.push({
      pageNumber: boundary.pageNumber,
      firstOrdinal: first.ordinal,
      lastOrdinal: last.ordinal,
    });

    for (let ordinal = first.ordinal; ordinal <= last.ordinal; ordinal += 1) {
      let surahId = first.surahId;
      while (
        surahId < last.surahId
        && ordinal >= (indexes.ordinalBeforeSurah.get(surahId + 1) ?? Number.POSITIVE_INFINITY) + 1
      ) {
        surahId += 1;
      }
      const before = indexes.ordinalBeforeSurah.get(surahId);
      const verseCounts = counts.get(surahId);
      if (before === undefined || !verseCounts) continue;
      const ayah = ordinal - before;
      if (ayah >= 1 && ayah < verseCounts.length) {
        verseCounts[ayah] = Math.min(255, verseCounts[ayah] + 1);
      }
    }
  }

  let uniqueCoveredAyahs = 0;
  let uncoveredAyahs = 0;
  let overlappingAyahs = 0;
  for (const surah of surahs) {
    const verseCounts = counts.get(surah.id);
    if (!verseCounts) continue;
    for (let ayah = 1; ayah <= surah.verses; ayah += 1) {
      if (verseCounts[ayah] === 1) uniqueCoveredAyahs += 1;
      else if (verseCounts[ayah] === 0) uncoveredAyahs += 1;
      else overlappingAyahs += 1;
    }
  }

  const continuityErrors: Array<Record<string, unknown>> = [];
  if (validRows.length > 0 && validRows[0].firstOrdinal !== 1) {
    continuityErrors.push({
      pageNumber: validRows[0].pageNumber,
      expectedFirstVerse: "1:1",
      actualFirstVerse: sorted.find((page) => page.pageNumber === validRows[0].pageNumber)?.firstVerseKey,
    });
  }
  for (let index = 1; index < validRows.length; index += 1) {
    const previous = validRows[index - 1];
    const current = validRows[index];
    if (current.firstOrdinal !== previous.lastOrdinal + 1) {
      continuityErrors.push({
        previousPage: previous.pageNumber,
        nextPage: current.pageNumber,
        previousLastVerseOrdinal: previous.lastOrdinal,
        nextFirstVerseOrdinal: current.firstOrdinal,
      });
    }
  }
  if (validRows.length > 0 && validRows.at(-1)!.lastOrdinal !== indexes.totalAyahs) {
    continuityErrors.push({
      pageNumber: validRows.at(-1)!.pageNumber,
      expectedLastVerse: asVerseKey(EXPECTED_CHAPTERS, surahs.find((surah) => surah.id === EXPECTED_CHAPTERS)?.verses ?? 0),
      actualLastVerseOrdinal: validRows.at(-1)!.lastOrdinal,
      expectedLastVerseOrdinal: indexes.totalAyahs,
    });
  }

  const missingPageNumbers = Array.from({ length: expectedPageCount }, (_, index) => index + 1)
    .filter((pageNumber) => !sorted.some((boundary) => boundary.pageNumber === pageNumber));
  const anomalyCount = uncoveredAyahs + overlappingAyahs;

  return {
    expectedPages: expectedPageCount,
    returnedPages: boundaries.length,
    uniqueCoveredAyahs,
    uncoveredAyahs,
    overlappingAyahs,
    complete:
      boundaries.length === expectedPageCount
      && missingPageNumbers.length === 0
      && anomalyCount === 0
      && boundaryErrors.length === 0
      && continuityErrors.length === 0,
    missingPageNumbers,
    boundaryErrors,
    continuityErrors,
    anomalyRanges: collectAnomalyRanges(counts, surahs, anomalyCount),
  };
}

function localConsistency(
  surahs: LocalSurah[],
  juzs: LocalJuz[],
  pageStarts: [number, number][],
  localPageRanges: LocalPageRange[],
  localJuzMappings: Map<number, Record<string, string>>,
) {
  const indexes = buildSurahIndexes(surahs);
  const pageRangeMismatches: Array<Record<string, unknown>> = [];

  for (const surah of surahs) {
    const calculatedStart = getLocalPageNumber(surah.id, 1, pageStarts);
    const calculatedEnd = getLocalPageNumber(surah.id, surah.verses, pageStarts);
    if (surah.pageStart !== calculatedStart || surah.pageEnd !== calculatedEnd) {
      pageRangeMismatches.push({
        surahId: surah.id,
        localStart: surah.pageStart,
        calculatedStart,
        localEnd: surah.pageEnd,
        calculatedEnd,
      });
    }
  }

  const localBoundaryCoverage = checkPageCoverage(localPageRanges, surahs, EXPECTED_PAGES);
  const localJuzApiShape: ApiJuz[] = juzs.map((juz) => ({
    juzNumber: juz.number,
    firstVerseId: juz.firstVerseId,
    lastVerseId: juz.lastVerseId,
    versesCount: juz.verseCount,
    verseMapping: localJuzMappings.get(juz.number) ?? {},
  }));
  const localJuzBoundaryCoverage = checkJuzCoverage(localJuzApiShape, surahs);
  const juzBoundaryMismatches: Array<Record<string, unknown>> = [];
  let previousLastVerseId = 0;
  for (const juz of [...juzs].sort((a, b) => a.number - b.number)) {
    const endOrdinal = verseOrdinal(
      juz.endSurahId,
      juz.endAyah,
      indexes.surahById,
      indexes.ordinalBeforeSurah,
    );
    const mapping = localJuzMappings.get(juz.number) ?? {};
    const firstChapterId = Object.keys(mapping).map(Number).sort((a, b) => a - b)[0];
    const firstRange = firstChapterId === undefined ? undefined : parseRange(mapping[String(firstChapterId)]);
    const startOrdinal = firstRange
      ? verseOrdinal(firstChapterId, firstRange.startAyah, indexes.surahById, indexes.ordinalBeforeSurah)
      : undefined;
    const mismatch = {
      juzNumber: juz.number,
      expectedFirstVerseId: previousLastVerseId + 1,
      firstVerseId: juz.firstVerseId,
      lastVerseId: juz.lastVerseId,
      startBoundaryOrdinal: startOrdinal ?? null,
      endBoundaryOrdinal: endOrdinal ?? null,
      verseCount: juz.verseCount,
    };

    if (
      juz.firstVerseId !== previousLastVerseId + 1
      || juz.firstVerseId !== startOrdinal
      || juz.lastVerseId !== endOrdinal
      || juz.lastVerseId - juz.firstVerseId + 1 !== juz.verseCount
    ) {
      juzBoundaryMismatches.push(mismatch);
    }
    previousLastVerseId = juz.lastVerseId;
  }

  return {
    surahRecords: surahs.length,
    totalAyahs: indexes.totalAyahs,
    surahIdsContinuous:
      surahs.length === EXPECTED_CHAPTERS
      && [...surahs].sort((a, b) => a.id - b.id).every((surah, index) => surah.id === index + 1),
    pageRecords: pageStarts.length,
    pageBoundariesCoverAllAyahs: localBoundaryCoverage.complete,
    pageRangeMismatches,
    juzRecords: juzs.length,
    juzBoundariesCoverAllAyahs: localJuzBoundaryCoverage.complete,
    juzBoundaryMismatches,
    juzCountTotal: juzs.reduce((sum, juz) => sum + juz.verseCount, 0),
  };
}

function parseRetryAfterMs(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;
  const dateMs = Date.parse(value);
  return Number.isNaN(dateMs) ? undefined : Math.max(0, dateMs - Date.now());
}

function retryDelayMs(attempt: number): number {
  return Math.min(8_000, 500 * (2 ** (attempt - 1)));
}

async function waitForSharedRateLimit(): Promise<void> {
  const waitMs = sharedRateLimitUntil - Date.now();
  if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
}

function extendSharedRateLimit(waitMs: number): void {
  sharedRateLimitUntil = Math.max(sharedRateLimitUntil, Date.now() + waitMs);
}

async function fetchPageBoundaryWithRetry(
  pageNumber: number,
  clientId: string,
  accessToken: string,
): Promise<PageLookupResult> {
  const url = new URL("/content/api/v4/pages/lookup", PRODUCTION_GATEWAY_URL);
  url.searchParams.set("mushaf", String(MADINAH_MUSHAF_ID));
  url.searchParams.set("page_number", String(pageNumber));

  for (let attempt = 1; attempt <= PAGE_LOOKUP_MAX_ATTEMPTS; attempt += 1) {
    await waitForSharedRateLimit();

    try {
      const response = await fetch(url, {
        headers: {
          "x-auth-token": accessToken,
          "x-client-id": clientId,
        },
        signal: AbortSignal.timeout(15_000),
      });

      if (!response.ok) {
        const retryAfter = parseRetryAfterMs(response.headers.get("retry-after"));
        await response.body?.cancel().catch(() => undefined);

        if (response.status === 429 && retryAfter !== undefined && retryAfter > MAX_RETRY_AFTER_MS) {
          return {
            pageNumber,
            ok: false,
            attempts: attempt,
            httpStatus: response.status,
            errorType: "RetryAfterExceedsSafetyWindow",
          };
        }

        if (response.status === 429 && retryAfter !== undefined) {
          extendSharedRateLimit(retryAfter);
        }

        if (TRANSIENT_HTTP_STATUSES.has(response.status) && attempt < PAGE_LOOKUP_MAX_ATTEMPTS) {
          if (response.status !== 429 || retryAfter === undefined) {
            await new Promise((resolve) => setTimeout(resolve, retryDelayMs(attempt)));
          }
          continue;
        }

        return { pageNumber, ok: false, attempts: attempt, httpStatus: response.status };
      }

      const payload = await response.json() as {
        pages?: Record<string, {
          first_verse_key?: unknown;
          last_verse_key?: unknown;
          from?: unknown;
          to?: unknown;
        }>;
      };
      const page = payload.pages?.[String(pageNumber)];
      const firstVerseKey = page?.first_verse_key ?? page?.from;
      const lastVerseKey = page?.last_verse_key ?? page?.to;
      if (typeof firstVerseKey !== "string" || typeof lastVerseKey !== "string") {
        return {
          pageNumber,
          ok: false,
          attempts: attempt,
          httpStatus: response.status,
          errorType: "PageBoundaryFieldsMissing",
        };
      }

      return { pageNumber, ok: true, attempts: attempt, firstVerseKey, lastVerseKey };
    } catch (error) {
      if (attempt < PAGE_LOOKUP_MAX_ATTEMPTS) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs(attempt)));
        continue;
      }
      return {
        pageNumber,
        ok: false,
        attempts: attempt,
        errorType: error instanceof Error ? error.name : typeof error,
      };
    }
  }

  return { pageNumber, ok: false, attempts: PAGE_LOOKUP_MAX_ATTEMPTS, errorType: "RetryLimitReached" };
}

async function fetchAllPageBoundaries(
  clientId: string,
  accessToken: string,
): Promise<PageLookupResult[]> {
  const pageNumbers = Array.from({ length: EXPECTED_PAGES }, (_, index) => index + 1);
  const results = new Array<PageLookupResult | undefined>(EXPECTED_PAGES);
  let nextIndex = 0;
  let stopReason: { httpStatus: number; errorType: string } | undefined;

  const worker = async () => {
    while (stopReason === undefined) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= pageNumbers.length) return;

      const result = await fetchPageBoundaryWithRetry(pageNumbers[index], clientId, accessToken);
      results[index] = result;
      if (!result.ok && (result.httpStatus === 401 || result.httpStatus === 403)) {
        stopReason = {
          httpStatus: result.httpStatus,
          errorType: "NotAttemptedAfterAuthorizationFailure",
        };
      } else if (!result.ok && result.errorType === "RetryAfterExceedsSafetyWindow") {
        stopReason = {
          httpStatus: result.httpStatus ?? 429,
          errorType: "NotAttemptedAfterLongRateLimit",
        };
      }
    }
  };

  await Promise.all(
    Array.from({ length: PAGE_LOOKUP_CONCURRENCY }, () => worker()),
  );

  return pageNumbers.map((pageNumber, index) => results[index] ?? {
    pageNumber,
    ok: false,
    attempts: 0,
    ...(stopReason ? { httpStatus: stopReason.httpStatus } : {}),
    errorType: stopReason?.errorType ?? "NotAttemptedAfterAuthorizationFailure",
    notAttempted: true,
  });
}

async function requestProductionPageToken(
  clientId: string,
  clientSecret: string,
): Promise<ApiResult<string>> {
  try {
    const response = await fetch(`${PRODUCTION_OAUTH_URL}/oauth2/token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        scope: "content.quran.read",
      }),
      signal: AbortSignal.timeout(15_000),
    });

    if (!response.ok) {
      const status = response.status;
      await response.body?.cancel().catch(() => undefined);
      return {
        ok: false,
        error: { operation: "Production page-lookup OAuth request", httpStatus: status, errorType: "HttpError" },
      };
    }

    const tokenPayload = await response.json() as { access_token?: unknown };
    if (typeof tokenPayload.access_token !== "string" || tokenPayload.access_token.length === 0) {
      return {
        ok: false,
        error: { operation: "Production page-lookup OAuth response", httpStatus: response.status, errorType: "AccessTokenMissing" },
      };
    }

    return { ok: true, data: tokenPayload.access_token };
  } catch (error) {
    return { ok: false, error: safeFailure("Production page-lookup OAuth request", error) };
  }
}

function comparePageBoundaries(
  localRanges: LocalPageRange[],
  apiPages: PageLookupResult[],
  surahs: LocalSurah[],
) {
  const localByNumber = new Map(localRanges.map((boundary) => [boundary.pageNumber, boundary]));
  const successfulApiPages = apiPages.filter((page): page is Extract<PageLookupResult, { ok: true }> => page.ok);
  const mismatches: Array<Record<string, unknown>> = [];

  for (const page of successfulApiPages) {
    const local = localByNumber.get(page.pageNumber);
    if (!local) {
      mismatches.push({ pageNumber: page.pageNumber, issue: "Local page boundary is missing" });
      continue;
    }
    if (
      local.firstVerseKey !== page.firstVerseKey
      || local.lastVerseKey !== page.lastVerseKey
    ) {
      mismatches.push({
        pageNumber: page.pageNumber,
        local: { firstVerseKey: local.firstVerseKey, lastVerseKey: local.lastVerseKey },
        api: { firstVerseKey: page.firstVerseKey, lastVerseKey: page.lastVerseKey },
      });
    }
  }

  const pageCoverage = checkPageCoverage(
    successfulApiPages.map(({ pageNumber, firstVerseKey, lastVerseKey }) => ({
      pageNumber,
      firstVerseKey,
      lastVerseKey,
    })),
    surahs,
    EXPECTED_PAGES,
  );

  return {
    localRecords: localRanges.length,
    requestedPages: apiPages.length,
    successfulRecords: successfulApiPages.length,
    matchingRecords: successfulApiPages.length - mismatches.length,
    failedPages: apiPages
      .filter((page) => !page.ok)
      .map(({ pageNumber, attempts, httpStatus, errorType, notAttempted }) => ({
        pageNumber,
        attempts,
        ...(httpStatus === undefined ? {} : { httpStatus }),
        ...(errorType === undefined ? {} : { errorType }),
        ...(notAttempted ? { notAttempted } : {}),
      })),
    mismatches,
    coverage: pageCoverage,
  };
}

async function main(): Promise<void> {
  const clientId = process.env.QURAN_PRODUCTION_CLIENT_ID;
  const clientSecret = process.env.QURAN_PRODUCTION_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    console.log(JSON.stringify({
      environment: "production",
      status: "not-run",
      credentials: {
        clientIdPresent: Boolean(clientId),
        clientSecretPresent: Boolean(clientSecret),
      },
      message: "Both production credential variables are required; no API requests were sent.",
    }, null, 2));
    process.exitCode = 1;
    return;
  }

  const [localSurahs, localJuzs, localPageStarts] = await Promise.all([
    readJson<LocalSurah[]>("artifacts/mywirdy/src/data/surahs.json"),
    readJson<LocalJuz[]>("artifacts/mywirdy/src/data/juzs.json"),
    readJson<[number, number][]>("artifacts/mywirdy/src/data/mushaf-pages.json"),
  ]);
  const { surahById, ordinalBeforeSurah, totalAyahs } = buildSurahIndexes(localSurahs);
  const localPageRanges = getLocalPageRanges(localPageStarts, surahById);
  const localJuzMappings = deriveLocalJuzMappings(localJuzs, surahById);
  const localChecks = localConsistency(
    localSurahs,
    localJuzs,
    localPageStarts,
    localPageRanges,
    localJuzMappings,
  );

  const client = createServerClient({
    clientId,
    clientSecret,
    contentScopeMode: "granular",
    services: {
      gatewayUrl: PRODUCTION_GATEWAY_URL,
      oauth2BaseUrl: PRODUCTION_OAUTH_URL,
    },
  });

  const chapterResult = await capture(
    "Production chapter metadata list",
    () => client.content.v4.chapters.list(),
  );
  const juzResult = await capture(
    "Production Juz metadata list",
    () => client.content.v4.juzs.list({ mushaf: MADINAH_MUSHAF_ID }),
  );
  const tokenResult = await requestProductionPageToken(clientId, clientSecret);

  const pageResults = tokenResult.ok
    ? await fetchAllPageBoundaries(clientId, tokenResult.data)
    : Array.from({ length: EXPECTED_PAGES }, (_, index): PageLookupResult => ({
        pageNumber: index + 1,
        ok: false,
        attempts: 0,
        ...(tokenResult.error.httpStatus === undefined ? {} : { httpStatus: tokenResult.error.httpStatus }),
        errorType: tokenResult.error.errorType,
        notAttempted: true,
      }));

  const chapterComparison = chapterResult.ok
    ? compareChapters(localSurahs, chapterResult.data)
    : {
        localRecords: localSurahs.length,
        apiRecords: 0,
        matchingRecords: 0,
        missingApiIds: [],
        extraApiIds: [],
        mismatches: [],
        nameFormattingDifferences: [],
        requestFailure: chapterResult.error,
      };
  const juzComparison = juzResult.ok
    ? compareJuzs(localJuzs, juzResult.data, localJuzMappings)
    : {
        localRecords: localJuzs.length,
        apiRecords: 0,
        matchingRecords: 0,
        missingApiNumbers: [],
        extraApiNumbers: [],
        mismatches: [],
        requestFailure: juzResult.error,
      };
  const juzCoverage = juzResult.ok
    ? checkJuzCoverage(juzResult.data, localSurahs)
    : {
        expectedAyahs: totalAyahs,
        uniqueCoveredAyahs: 0,
        uncoveredAyahs: totalAyahs,
        overlappingAyahs: 0,
        complete: false,
        anomalyRanges: [],
        malformedMappings: [],
      };
  const pageComparison = comparePageBoundaries(localPageRanges, pageResults, localSurahs);

  const pageFailures = pageResults.filter((page) => !page.ok).length;
  const localIssueCount =
    Number(!localChecks.surahIdsContinuous)
    + Number(localChecks.totalAyahs !== EXPECTED_AYAHS)
    + Number(localChecks.pageRecords !== EXPECTED_PAGES)
    + Number(!localChecks.pageBoundariesCoverAllAyahs)
    + localChecks.pageRangeMismatches.length
    + Number(localChecks.juzRecords !== EXPECTED_JUZS)
    + Number(!localChecks.juzBoundariesCoverAllAyahs)
    + localChecks.juzBoundaryMismatches.length;
  const issueCount =
    chapterComparison.missingApiIds.length
    + chapterComparison.extraApiIds.length
    + chapterComparison.mismatches.length
    + juzComparison.missingApiNumbers.length
    + juzComparison.extraApiNumbers.length
    + juzComparison.mismatches.length
    + pageFailures
    + pageComparison.mismatches.length
    + localIssueCount
    + Number(!pageComparison.coverage.complete)
    + Number(!juzCoverage.complete)
    + (chapterResult.ok ? 0 : 1)
    + (juzResult.ok ? 0 : 1)
    + (tokenResult.ok ? 0 : 1);

  const report = {
    environment: "production",
    status: issueCount > 0
      ? "completed-with-issues"
      : chapterComparison.nameFormattingDifferences.length > 0
        ? "complete-with-name-formatting-differences"
        : "complete-match",
    endpoints: {
      gateway: PRODUCTION_GATEWAY_URL,
      oauth: PRODUCTION_OAUTH_URL,
      mushafId: MADINAH_MUSHAF_ID,
      verseTextRequested: false,
    },
    summary: {
      totalRecordsChecked:
        chapterComparison.localRecords + juzComparison.localRecords + localPageRanges.length,
      chapterRecordsMatched: chapterComparison.matchingRecords,
      juzRecordsMatched: juzComparison.matchingRecords,
      pageBoundariesMatched: pageComparison.matchingRecords,
      issueCount,
    },
    localConsistency: localChecks,
    chapters: chapterComparison,
    juzs: {
      ...juzComparison,
      ayahCoverage: juzCoverage,
    },
    pages: pageComparison,
    quranCoverage: {
      expectedAyahs: EXPECTED_AYAHS,
      localSurahAyahTotal: totalAyahs,
      localPageBoundariesCoverAllAyahs: localChecks.pageBoundariesCoverAllAyahs,
      apiPageBoundariesCoverAllAyahs: pageComparison.coverage.complete,
      apiJuzBoundariesCoverAllAyahs: juzCoverage.complete,
      allApiBoundariesCoverAllAyahs:
        totalAyahs === EXPECTED_AYAHS
        && pageComparison.coverage.complete
        && juzCoverage.complete,
    },
    requestFailures: {
      ...(chapterResult.ok ? {} : { chapters: chapterResult.error }),
      ...(juzResult.ok ? {} : { juzs: juzResult.error }),
      ...(tokenResult.ok ? {} : { pageLookupAuthentication: tokenResult.error }),
    },
  };

  console.log(JSON.stringify(report, null, 2));
  if (issueCount > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(JSON.stringify({
    environment: "production",
    status: "failed",
    errorType: error instanceof Error ? error.name : typeof error,
  }));
  process.exitCode = 1;
});
