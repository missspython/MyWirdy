import { createServerClient } from "@quranjs/api/server";
import { mkdir, readFile, writeFile } from "node:fs/promises";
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
const PAGE_AUDIT_ARTIFACT_PATH =
  "artifacts/api-server/reports/quran-foundation-production-mushaf-1-qcf-v2-page-boundaries.json";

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

type CollectionAudit = {
  returnedRecords: number;
  uniqueRecords: number;
  expectedRecords: number;
  duplicateIds: number[];
  missingIds: number[];
  unexpectedIds: number[];
  invalidIdRecords: number;
  complete: boolean;
};

type PageRetrievalAudit = {
  requested: number;
  attempted: number;
  successful: number;
  failed: number;
  unattempted: number;
  attemptedPageNumbers: number[];
  successfulPageNumbers: number[];
  failedPageNumbers: number[];
  unattemptedPageNumbers: number[];
  missingPageNumbers: number[];
  unexpectedPageNumbers: number[];
  complete: boolean;
};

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

function auditCollection<T>(
  records: T[],
  expectedIds: number[],
  getId: (record: T) => unknown,
): CollectionAudit {
  const expected = new Set(expectedIds);
  const counts = new Map<number, number>();
  let invalidIdRecords = 0;

  for (const record of records) {
    const rawId = getId(record);
    if (typeof rawId !== "number" || !Number.isInteger(rawId) || rawId < 1) {
      invalidIdRecords += 1;
      continue;
    }
    counts.set(rawId, (counts.get(rawId) ?? 0) + 1);
  }

  const duplicateIds = [...counts]
    .filter(([, count]) => count > 1)
    .map(([id]) => id)
    .sort((a, b) => a - b);
  const missingIds = expectedIds.filter((id) => !counts.has(id));
  const unexpectedIds = [...counts.keys()]
    .filter((id) => !expected.has(id))
    .sort((a, b) => a - b);
  const uniqueRecords = counts.size;

  return {
    returnedRecords: records.length,
    uniqueRecords,
    expectedRecords: expectedIds.length,
    duplicateIds,
    missingIds,
    unexpectedIds,
    invalidIdRecords,
    complete:
      records.length === expectedIds.length
      && uniqueRecords === expectedIds.length
      && duplicateIds.length === 0
      && missingIds.length === 0
      && unexpectedIds.length === 0
      && invalidIdRecords === 0,
  };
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
  const collectionAudit = auditCollection(
    apiChapters,
    Array.from({ length: EXPECTED_CHAPTERS }, (_, index) => index + 1),
    (chapter) => chapter?.id,
  );
  const apiById = new Map<number, ApiChapter>();
  for (const chapter of apiChapters) {
    const id = chapter?.id;
    if (
      typeof id === "number"
      && Number.isInteger(id)
      && id >= 1
      && id <= EXPECTED_CHAPTERS
    ) {
      apiById.set(id, chapter);
    }
  }
  const mismatches: Array<Record<string, unknown>> = [];
  const nameFormattingDifferences: Array<Record<string, unknown>> = [];
  let matchingRecords = 0;

  for (const surah of localSurahs) {
    const chapter = apiById.get(surah.id);
    if (!chapter) continue;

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
    ] as const satisfies ReadonlyArray<readonly [string, string, unknown]>) {
      if (localValue === apiValue) continue;
      if (typeof apiValue !== "string") {
        recordMismatches.push({ field, local: localValue, api: apiValue ?? null, issue: "Missing or invalid API field" });
      } else if (normalizeName(localValue) === normalizeName(apiValue)) {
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

  return {
    localRecords: localSurahs.length,
    apiRecords: apiChapters.length,
    matchingRecords,
    completeness: collectionAudit,
    mismatches,
    nameFormattingDifferences,
  };
}

function formatRange(range: VerseRange): string {
  return `${range.startAyah}-${range.endAyah}`;
}

function parseRange(value: unknown): VerseRange | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const match = /^\s*(\d+)(?:\s*[-–—−]\s*(\d+))?\s*$/u.exec(String(value));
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
  const collectionAudit = auditCollection(
    apiJuzs,
    Array.from({ length: EXPECTED_JUZS }, (_, index) => index + 1),
    (juz) => juz?.juzNumber,
  );
  const apiByNumber = new Map<number, ApiJuz>();
  for (const juz of apiJuzs) {
    const number = juz?.juzNumber;
    if (
      typeof number === "number"
      && Number.isInteger(number)
      && number >= 1
      && number <= EXPECTED_JUZS
    ) {
      apiByNumber.set(number, juz);
    }
  }
  const mismatches: Array<Record<string, unknown>> = [];
  let matchingRecords = 0;

  for (const local of localJuzs) {
    const api = apiByNumber.get(local.number);
    if (!api) continue;

    const differences: Array<Record<string, unknown>> = [];
    for (const [field, localValue, apiValue] of [
      ["firstVerseId", local.firstVerseId, api.firstVerseId],
      ["lastVerseId", local.lastVerseId, api.lastVerseId],
      ["verseCount", local.verseCount, api.versesCount],
    ] as const) {
      if (localValue !== apiValue) differences.push({ field, local: localValue, api: apiValue });
    }

    const expectedMapping = localMappings.get(local.number) ?? {};
    const rawApiMapping: unknown = api.verseMapping;
    const isApiMappingValid =
      rawApiMapping !== null && typeof rawApiMapping === "object" && !Array.isArray(rawApiMapping);
    const apiMapping = isApiMappingValid ? rawApiMapping as Record<string, unknown> : {};
    if (!isApiMappingValid) {
      differences.push({
        field: "verseMapping",
        local: expectedMapping,
        api: rawApiMapping ?? null,
        issue: "Missing or invalid mapping object",
      });
    }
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

  return {
    localRecords: localJuzs.length,
    apiRecords: apiJuzs.length,
    matchingRecords,
    completeness: collectionAudit,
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

function checkJuzCoverage(
  juzs: ApiJuz[],
  surahs: LocalSurah[],
  expectedAyahCount: number = EXPECTED_AYAHS,
) {
  const indexes = buildSurahIndexes(surahs);
  const counts = new Map(surahs.map((surah) => [surah.id, new Uint8Array(surah.verses + 1)]));
  const malformedMappings: Array<Record<string, unknown>> = [];
  const boundaryMismatches: Array<Record<string, unknown>> = [];

  for (const juz of juzs) {
    const mappedRanges: Array<{
      chapterId: number;
      startAyah: number;
      endAyah: number;
      firstVerseId: number;
      lastVerseId: number;
    }> = [];
    const rawMapping: unknown = juz.verseMapping;
    const mappingEntries =
      rawMapping !== null && typeof rawMapping === "object" && !Array.isArray(rawMapping)
        ? Object.entries(rawMapping as Record<string, unknown>)
        : [];
    for (const [chapterKey, rawRange] of mappingEntries) {
      const surahId = Number(chapterKey);
      const surah = indexes.surahById.get(surahId);
      const range = parseRange(rawRange);
      if (
        !surah
        || !Number.isInteger(surahId)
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
      const firstVerseId = verseOrdinal(
        surahId,
        range.startAyah,
        indexes.surahById,
        indexes.ordinalBeforeSurah,
      );
      const lastVerseId = verseOrdinal(
        surahId,
        range.endAyah,
        indexes.surahById,
        indexes.ordinalBeforeSurah,
      );
      if (firstVerseId !== undefined && lastVerseId !== undefined) {
        mappedRanges.push({ chapterId: surahId, ...range, firstVerseId, lastVerseId });
      }
    }

    mappedRanges.sort((a, b) => a.firstVerseId - b.firstVerseId);
    const mappedVerseCount = mappedRanges.reduce(
      (sum, range) => sum + range.endAyah - range.startAyah + 1,
      0,
    );
    const firstMappedVerseId = mappedRanges[0]?.firstVerseId;
    const lastMappedVerseId = mappedRanges.at(-1)?.lastVerseId;
    const internalGapsOrOverlaps: Array<Record<string, unknown>> = [];
    for (let index = 1; index < mappedRanges.length; index += 1) {
      const previous = mappedRanges[index - 1];
      const current = mappedRanges[index];
      if (current.firstVerseId !== previous.lastVerseId + 1) {
        internalGapsOrOverlaps.push({
          previousChapterId: previous.chapterId,
          previousEndAyah: previous.endAyah,
          nextChapterId: current.chapterId,
          nextStartAyah: current.startAyah,
          expectedNextVerseId: previous.lastVerseId + 1,
          actualNextVerseId: current.firstVerseId,
        });
      }
    }
    if (
      mappedRanges.length === 0
      || firstMappedVerseId !== juz.firstVerseId
      || lastMappedVerseId !== juz.lastVerseId
      || mappedVerseCount !== juz.versesCount
      || internalGapsOrOverlaps.length > 0
    ) {
      boundaryMismatches.push({
        juzNumber: juz.juzNumber,
        firstVerseId: juz.firstVerseId,
        mappedFirstVerseId: firstMappedVerseId ?? null,
        lastVerseId: juz.lastVerseId,
        mappedLastVerseId: lastMappedVerseId ?? null,
        versesCount: juz.versesCount,
        mappedVerseCount,
        internalGapsOrOverlaps,
      });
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
    expectedAyahs: expectedAyahCount,
    localSurahAyahTotal: indexes.totalAyahs,
    uniqueCoveredAyahs,
    uncoveredAyahs,
    overlappingAyahs,
    complete:
      indexes.totalAyahs === expectedAyahCount
      && anomalyCount === 0
      && malformedMappings.length === 0
      && boundaryMismatches.length === 0,
    anomalyRanges: collectAnomalyRanges(counts, surahs, anomalyCount),
    malformedMappings,
    boundaryMismatches,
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
    juzIdsContinuous:
      juzs.length === EXPECTED_JUZS
      && [...juzs].sort((a, b) => a.number - b.number).every((juz, index) => juz.number === index + 1),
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

function auditPageRetrieval(results: PageLookupResult[]): PageRetrievalAudit {
  const expectedPageNumbers = Array.from({ length: EXPECTED_PAGES }, (_, index) => index + 1);
  const returnedPageNumbers = results.map((result) => result.pageNumber);
  const returnedSet = new Set(returnedPageNumbers);
  const attempted = results.filter((result) => result.attempts > 0);
  const successful = results.filter((result) => result.ok);
  const failed = results.filter((result) => !result.ok && result.attempts > 0);
  const unattempted = results.filter((result) => !result.ok && result.attempts === 0);
  const missingPageNumbers = expectedPageNumbers.filter((pageNumber) => !returnedSet.has(pageNumber));
  const expectedSet = new Set(expectedPageNumbers);
  const unexpectedPageNumbers = [...returnedSet]
    .filter((pageNumber) => !expectedSet.has(pageNumber))
    .sort((a, b) => a - b);
  const hasDuplicatePageNumbers = returnedPageNumbers.length !== returnedSet.size;

  return {
    requested: results.length,
    attempted: attempted.length,
    successful: successful.length,
    failed: failed.length,
    unattempted: unattempted.length,
    attemptedPageNumbers: attempted.map((result) => result.pageNumber),
    successfulPageNumbers: successful.map((result) => result.pageNumber),
    failedPageNumbers: failed.map((result) => result.pageNumber),
    unattemptedPageNumbers: unattempted.map((result) => result.pageNumber),
    missingPageNumbers,
    unexpectedPageNumbers,
    complete:
      results.length === EXPECTED_PAGES
      && returnedSet.size === EXPECTED_PAGES
      && !hasDuplicatePageNumbers
      && missingPageNumbers.length === 0
      && unexpectedPageNumbers.length === 0
      && attempted.length === EXPECTED_PAGES
      && successful.length === EXPECTED_PAGES
      && failed.length === 0
      && unattempted.length === 0,
  };
}

async function savePageBoundaryAudit(
  results: PageLookupResult[],
  surahs: LocalSurah[],
  localPageStarts: [number, number][],
): Promise<Record<string, unknown>> {
  const retrieval = auditPageRetrieval(results);
  const boundaries: PageBoundary[] = results
    .filter((result): result is Extract<PageLookupResult, { ok: true }> => result.ok)
    .map(({ pageNumber, firstVerseKey, lastVerseKey }) => ({
      pageNumber,
      firstVerseKey,
      lastVerseKey,
    }));
  const coverage = checkPageCoverage(boundaries, surahs, EXPECTED_PAGES);
  const expectedAyahCount = surahs.reduce((total, surah) => total + surah.verses, 0);
  const complete =
    retrieval.complete
    && boundaries.length === EXPECTED_PAGES
    && boundaries[0]?.firstVerseKey === "1:1"
    && boundaries.at(-1)?.lastVerseKey === "114:6"
    && coverage.complete
    && coverage.uniqueCoveredAyahs === EXPECTED_AYAHS
    && coverage.uncoveredAyahs === 0
    && coverage.overlappingAyahs === 0
    && expectedAyahCount === EXPECTED_AYAHS;

  if (!complete) {
    return {
      saved: false,
      errorType: "IncompleteOrInvalidPageBoundaryDataset",
      requested: EXPECTED_PAGES,
      returned: boundaries.length,
      retrievalComplete: retrieval.complete,
      coverageComplete: coverage.complete,
      uniqueCoveredAyahs: coverage.uniqueCoveredAyahs,
    };
  }

  const qcfV2PageStarts = boundaries.map(({ firstVerseKey }) => {
    const [surahId, ayah] = firstVerseKey.split(":").map(Number);
    return [surahId, ayah] as [number, number];
  });
  const changedPageStarts = qcfV2PageStarts.flatMap((qcfV2, index) => {
    const local = localPageStarts[index];
    return local[0] === qcfV2[0] && local[1] === qcfV2[1]
      ? []
      : [{ pageNumber: index + 1, local, qcfV2 }];
  });
  const unchangedPageStarts = EXPECTED_PAGES - changedPageStarts.length;
  const surahPageRangeChanges = surahs.flatMap((surah) => {
    const pageStart = getLocalPageNumber(surah.id, 1, qcfV2PageStarts);
    const pageEnd = getLocalPageNumber(surah.id, surah.verses, qcfV2PageStarts);
    return surah.pageStart === pageStart && surah.pageEnd === pageEnd
      ? []
      : [{
          surahId: surah.id,
          name: surah.name,
          local: { pageStart: surah.pageStart, pageEnd: surah.pageEnd },
          qcfV2: { pageStart, pageEnd },
        }];
  });

  const artifact = {
    source: {
      provider: "Quran Foundation Content API",
      environment: "production",
      apiVersion: 4,
      endpoint: `${PRODUCTION_GATEWAY_URL}/content/api/v4/pages/lookup`,
      mushafId: MADINAH_MUSHAF_ID,
      mushafName: "QCF V2",
      edition: "Modern Madinah Mushaf",
      responseFields: ["first_verse_key", "last_verse_key"],
    },
    retrievedAt: new Date().toISOString(),
    pageCount: EXPECTED_PAGES,
    ayahCount: EXPECTED_AYAHS,
    validation: {
      uniquePages: retrieval.complete,
      pageNumbersAreComplete: retrieval.complete,
      firstPageStartsAt: boundaries[0].firstVerseKey,
      lastPageEndsAt: boundaries.at(-1)!.lastVerseKey,
      allVerseKeysValid: coverage.boundaryErrors.length === 0,
      ayahCoverageComplete: coverage.complete,
      uniqueCoveredAyahs: coverage.uniqueCoveredAyahs,
      uncoveredAyahs: coverage.uncoveredAyahs,
      overlappingAyahs: coverage.overlappingAyahs,
      boundaryErrors: coverage.boundaryErrors,
      continuityErrors: coverage.continuityErrors,
    },
    comparisonWithLocalPageStarts: {
      changedEntries: changedPageStarts.length,
      unchangedEntries: unchangedPageStarts,
      totalEntries: EXPECTED_PAGES,
      countsSumToTotal: changedPageStarts.length + unchangedPageStarts === EXPECTED_PAGES,
      changedPages: changedPageStarts,
    },
    surahPageRangeChanges,
    pageBoundaries: boundaries.map(({ pageNumber, firstVerseKey, lastVerseKey }) => ({
      page_number: pageNumber,
      first_verse_key: firstVerseKey,
      last_verse_key: lastVerseKey,
    })),
  };

  const outputPath = path.join(workspaceRoot, PAGE_AUDIT_ARTIFACT_PATH);
  await mkdir(path.dirname(outputPath), { recursive: true });
  try {
    await writeFile(outputPath, `${JSON.stringify(artifact, null, 2)}\n`, {
      encoding: "utf8",
      flag: "wx",
    });
  } catch (error) {
    return {
      saved: false,
      errorType: error instanceof Error ? error.name : typeof error,
      path: PAGE_AUDIT_ARTIFACT_PATH,
    };
  }

  return {
    saved: true,
    path: PAGE_AUDIT_ARTIFACT_PATH,
    pageRecords: boundaries.length,
    changedEntries: changedPageStarts.length,
    unchangedEntries: unchangedPageStarts,
    totalEntries: EXPECTED_PAGES,
    changedCountsSumToTotal:
      changedPageStarts.length + unchangedPageStarts === EXPECTED_PAGES,
    surahPageRangeChanges: surahPageRangeChanges.length,
  };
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
  const retrieval = auditPageRetrieval(apiPages);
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
    retrieval,
    successfulRecords: successfulApiPages.length,
    matchingRecords: successfulApiPages.length - mismatches.length,
    failedPages: apiPages
      .filter((page): page is Extract<PageLookupResult, { ok: false }> => !page.ok && page.attempts > 0)
      .map(({ pageNumber, attempts, httpStatus, errorType, notAttempted }) => ({
        pageNumber,
        attempts,
        ...(httpStatus === undefined ? {} : { httpStatus }),
        ...(errorType === undefined ? {} : { errorType }),
        ...(notAttempted ? { notAttempted } : {}),
      })),
    unattemptedPages: apiPages
      .filter((page): page is Extract<PageLookupResult, { ok: false }> => !page.ok && page.attempts === 0)
      .map(({ pageNumber, httpStatus, errorType }) => ({
        pageNumber,
        ...(httpStatus === undefined ? {} : { httpStatus }),
        ...(errorType === undefined ? {} : { errorType }),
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
      status: "INCOMPLETE",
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
  const chapterPayload: unknown = chapterResult.ok ? chapterResult.data : undefined;
  const juzPayload: unknown = juzResult.ok ? juzResult.data : undefined;
  const chapterArrayValid = Array.isArray(chapterPayload);
  const juzArrayValid = Array.isArray(juzPayload);
  const apiChapters = chapterArrayValid ? chapterPayload as ApiChapter[] : [];
  const apiJuzs = juzArrayValid ? juzPayload as ApiJuz[] : [];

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

  const chapterComparison = compareChapters(localSurahs, apiChapters);
  const juzComparison = compareJuzs(localJuzs, apiJuzs, localJuzMappings);
  const juzCoverage = checkJuzCoverage(apiJuzs, localSurahs);
  const pageComparison = comparePageBoundaries(localPageRanges, pageResults, localSurahs);
  const localIssueCount =
    Number(!localChecks.surahIdsContinuous)
    + Number(localChecks.totalAyahs !== EXPECTED_AYAHS)
    + Number(localChecks.pageRecords !== EXPECTED_PAGES)
    + Number(!localChecks.pageBoundariesCoverAllAyahs)
    + localChecks.pageRangeMismatches.length
    + Number(localChecks.juzRecords !== EXPECTED_JUZS)
    + Number(!localChecks.juzIdsContinuous)
    + Number(!localChecks.juzBoundariesCoverAllAyahs)
    + localChecks.juzBoundaryMismatches.length;
  const chapterDifferences =
    chapterComparison.mismatches.length
    + chapterComparison.completeness.duplicateIds.length
    + chapterComparison.completeness.unexpectedIds.length
    + chapterComparison.completeness.invalidIdRecords;
  const juzDifferences =
    juzComparison.mismatches.length
    + juzComparison.completeness.duplicateIds.length
    + juzComparison.completeness.unexpectedIds.length
    + juzComparison.completeness.invalidIdRecords
    + juzCoverage.malformedMappings.length
    + juzCoverage.boundaryMismatches.length
    + Number(juzComparison.completeness.complete && juzCoverage.overlappingAyahs > 0)
    + Number(juzComparison.completeness.complete && juzCoverage.uncoveredAyahs > 0);
  const pageDifferences =
    pageComparison.mismatches.length
    + Number(pageComparison.retrieval.complete && pageComparison.coverage.boundaryErrors.length > 0)
    + Number(pageComparison.retrieval.complete && pageComparison.coverage.continuityErrors.length > 0)
    + Number(pageComparison.retrieval.complete && pageComparison.coverage.overlappingAyahs > 0)
    + Number(pageComparison.retrieval.complete && pageComparison.coverage.uncoveredAyahs > 0);
  const confirmedDifferenceCount = chapterDifferences + juzDifferences + pageDifferences + localIssueCount;

  const incompleteReasons: string[] = [];
  if (!chapterResult.ok) incompleteReasons.push("Chapter metadata request failed.");
  else if (!chapterArrayValid) incompleteReasons.push("Chapter metadata response was not an array.");
  if (!chapterComparison.completeness.complete) {
    incompleteReasons.push("Chapter metadata did not contain exactly one valid record for each ID 1–114.");
  }
  if (!juzResult.ok) incompleteReasons.push("Juz metadata request failed.");
  else if (!juzArrayValid) incompleteReasons.push("Juz metadata response was not an array.");
  if (!juzComparison.completeness.complete) {
    incompleteReasons.push("Juz metadata did not contain exactly one valid record for each number 1–30.");
  }
  if (!tokenResult.ok) incompleteReasons.push("Production page-lookup authentication failed.");
  if (!pageComparison.retrieval.complete) {
    incompleteReasons.push("Not all 604 page lookups were successfully completed.");
  }
  if (!juzCoverage.complete) incompleteReasons.push("Juz Ayah coverage could not be established.");
  if (!pageComparison.coverage.complete) incompleteReasons.push("Page Ayah coverage could not be established.");
  if (totalAyahs !== EXPECTED_AYAHS) incompleteReasons.push("Local Surah metadata does not total 6,236 Ayahs.");

  const allRequiredChecksComplete =
    chapterResult.ok
    && chapterArrayValid
    && chapterComparison.completeness.complete
    && juzResult.ok
    && juzArrayValid
    && juzComparison.completeness.complete
    && tokenResult.ok
    && pageComparison.retrieval.complete
    && juzCoverage.complete
    && pageComparison.coverage.complete
    && localChecks.surahIdsContinuous
    && localChecks.juzIdsContinuous
    && totalAyahs === EXPECTED_AYAHS;
  const status = determineValidationStatus(confirmedDifferenceCount, allRequiredChecksComplete);

  const report = {
    environment: "production",
    status,
    statusRules: {
      PASS: "All required datasets were retrieved, completeness was established, and all comparisons passed.",
      FAIL: "At least one confirmed data or calculation discrepancy was found.",
      INCOMPLETE: "Required data, requests, pagination/completeness evidence, or coverage checks were insufficient.",
    },
    incompleteReasons,
    endpoints: {
      gateway: PRODUCTION_GATEWAY_URL,
      oauth: PRODUCTION_OAUTH_URL,
      mushafId: MADINAH_MUSHAF_ID,
      verseTextRequested: false,
    },
    metadataListCompleteness: {
      sdkVersion: "3.21.0",
      paginationBehavior:
        "The SDK declarations expose chapters.list() as Chapter[] and juzs.list() as Juz[]; the documented convenience methods are Get all, with no pagination wrapper or pagination metadata. Completeness is established by exact expected unique IDs.",
      chapters: chapterComparison.completeness,
      juzs: juzComparison.completeness,
    },
    summary: {
      expectedRecords: {
        chapters: EXPECTED_CHAPTERS,
        juzs: EXPECTED_JUZS,
        pageBoundaries: EXPECTED_PAGES,
      },
      confirmedDifferenceCount,
      nameFormattingDifferenceCount: chapterComparison.nameFormattingDifferences.length,
      chapterRecordsMatched: chapterComparison.matchingRecords,
      juzRecordsMatched: juzComparison.matchingRecords,
      pageBoundariesMatched: pageComparison.matchingRecords,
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
      apiPageBoundariesCoverAllAyahs:
        pageComparison.retrieval.complete && pageComparison.coverage.complete,
      apiJuzBoundariesCoverAllAyahs: juzCoverage.complete,
      allApiBoundariesCoverAllAyahs:
        totalAyahs === EXPECTED_AYAHS
        && pageComparison.retrieval.complete
        && pageComparison.coverage.complete
        && juzCoverage.complete,
    },
    requestFailures: {
      ...(chapterResult.ok
        ? chapterArrayValid ? {} : { chapters: { operation: "Production chapter metadata list", errorType: "UnexpectedResponseShape" } }
        : { chapters: chapterResult.error }),
      ...(juzResult.ok
        ? juzArrayValid ? {} : { juzs: { operation: "Production Juz metadata list", errorType: "UnexpectedResponseShape" } }
        : { juzs: juzResult.error }),
      ...(tokenResult.ok ? {} : { pageLookupAuthentication: tokenResult.error }),
    },
    ...(process.argv.includes("--save-page-audit")
      ? {
          pageBoundaryAuditArtifact: await savePageBoundaryAudit(
            pageResults,
            localSurahs,
            localPageStarts,
          ),
        }
      : {}),
  };

  console.log(JSON.stringify(report, null, 2));
  if (status !== "PASS") process.exitCode = 1;
}

type ValidationStatus = "PASS" | "FAIL" | "INCOMPLETE";

function determineValidationStatus(
  confirmedDifferenceCount: number,
  allRequiredChecksComplete: boolean,
): ValidationStatus {
  if (confirmedDifferenceCount > 0) return "FAIL";
  return allRequiredChecksComplete ? "PASS" : "INCOMPLETE";
}

function assertLocalTest(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Local test failed: ${message}`);
}

async function runLocalTests(): Promise<void> {
  let testsPassed = 0;
  const check = (condition: unknown, message: string) => {
    assertLocalTest(condition, message);
    testsPassed += 1;
  };

  const basicRange = parseRange("1-7");
  check(basicRange?.startAyah === 1 && basicRange.endAyah === 7, 'parses "1-7"');
  const unicodeRange = parseRange(" 2–9 ");
  check(unicodeRange?.startAyah === 2 && unicodeRange.endAyah === 9, "parses a trimmed Unicode-dash range");
  check(parseRange("7")?.endAyah === 7, "parses a single-Ayah range");
  check(
    parseRange("1-") === undefined
      && parseRange("7-5") === undefined
      && parseRange("0-7") === undefined
      && parseRange("") === undefined
      && parseRange(null) === undefined
      && parseRange(undefined) === undefined,
    "rejects malformed, reversed, zero-based, and missing ranges",
  );

  const fixtureSurahs: LocalSurah[] = [
    { id: 1, name: "A", arabic: "A", verses: 2, pageStart: 1, pageEnd: 1, translation: "A" },
    { id: 2, name: "B", arabic: "B", verses: 3, pageStart: 1, pageEnd: 1, translation: "B" },
    { id: 3, name: "C", arabic: "C", verses: 2, pageStart: 1, pageEnd: 1, translation: "C" },
  ];
  const fixtureJuzs: LocalJuz[] = [
    { number: 1, endSurahId: 1, endAyah: 2, firstVerseId: 1, lastVerseId: 2, verseCount: 2 },
    { number: 30, endSurahId: 3, endAyah: 2, firstVerseId: 3, lastVerseId: 7, verseCount: 5 },
  ];
  const fixtureMappings = deriveLocalJuzMappings(
    fixtureJuzs,
    new Map(fixtureSurahs.map((surah) => [surah.id, surah])),
  );
  check(fixtureMappings.get(1)?.["1"] === "1-2", "checks the first Juz begins at 1:1");
  check(
    fixtureMappings.get(30)?.["2"] === "1-3" && fixtureMappings.get(30)?.["3"] === "1-2",
    "checks a Juz range crossing multiple chapters and the last Juz boundary",
  );

  const fixtureApiJuzs: ApiJuz[] = fixtureJuzs.map((juz) => ({
    juzNumber: juz.number,
    firstVerseId: juz.firstVerseId,
    lastVerseId: juz.lastVerseId,
    versesCount: juz.verseCount,
    verseMapping: fixtureMappings.get(juz.number) ?? {},
  }));
  const validCoverage = checkJuzCoverage(fixtureApiJuzs, fixtureSurahs, 7);
  check(
    validCoverage.complete && validCoverage.uniqueCoveredAyahs === 7,
    "checks all fixture Ayahs are covered by contiguous Juz ranges",
  );
  const malformedCoverage = checkJuzCoverage(
    [{ ...fixtureApiJuzs[0], verseMapping: { "1": "malformed" } }],
    fixtureSurahs,
    7,
  );
  check(
    !malformedCoverage.complete && malformedCoverage.malformedMappings.length > 0,
    "does not count malformed mappings as valid coverage",
  );
  const malformedCompare = compareJuzs(
    [fixtureJuzs[0]],
    [{ ...fixtureApiJuzs[0], verseMapping: { "1": "malformed" } }],
    fixtureMappings,
  );
  check(
    malformedCompare.matchingRecords === 0 && malformedCompare.mismatches.length === 1,
    "does not count failed range parsing as a valid Juz match",
  );
  const missingCoverage = checkJuzCoverage(
    [{ ...fixtureApiJuzs[0], verseMapping: {} }],
    fixtureSurahs,
    7,
  );
  check(!missingCoverage.complete && missingCoverage.uncoveredAyahs === 7, "detects missing Juz ranges");

  const duplicateAudit = auditCollection(
    [{ id: 1 }, { id: 1 }, { id: 3 }],
    [1, 2],
    (record) => record.id,
  );
  check(
    !duplicateAudit.complete
      && duplicateAudit.duplicateIds[0] === 1
      && duplicateAudit.missingIds[0] === 2
      && duplicateAudit.unexpectedIds[0] === 3,
    "detects duplicate, missing, and unexpected IDs",
  );
  const invalidIdRecords: Array<{ id: unknown }> = [
    { id: "1" },
    { id: true },
    { id: null },
    { id: 1.5 },
    { id: Number.NaN },
    { id: { value: 1 } },
  ];
  const invalidIdAudit = auditCollection(invalidIdRecords, [1, 2], (record) => record.id);
  check(
    !invalidIdAudit.complete
      && invalidIdAudit.invalidIdRecords === invalidIdRecords.length
      && invalidIdAudit.uniqueRecords === 0
      && invalidIdAudit.missingIds.length === 2,
    "rejects string, boolean, null, decimal, NaN, and object IDs",
  );
  const outOfRangeAudit = auditCollection(
    [{ id: 1 }, { id: 2 }, { id: 3 }],
    [1, 2],
    (record) => record.id,
  );
  check(
    !outOfRangeAudit.complete && outOfRangeAudit.unexpectedIds[0] === 3,
    "rejects integer IDs outside the expected range",
  );
  const malformedChapter = {
    id: "1",
    nameSimple: fixtureSurahs[0].name,
    nameArabic: fixtureSurahs[0].arabic,
    versesCount: fixtureSurahs[0].verses,
  } as unknown as ApiChapter;
  const malformedJuz = {
    ...fixtureApiJuzs[0],
    juzNumber: true,
  } as unknown as ApiJuz;
  const malformedChapterComparison = compareChapters([fixtureSurahs[0]], [malformedChapter]);
  const malformedJuzComparison = compareJuzs([fixtureJuzs[0]], [malformedJuz], fixtureMappings);
  check(
    malformedChapterComparison.matchingRecords === 0
      && malformedChapterComparison.completeness.invalidIdRecords === 1
      && malformedJuzComparison.matchingRecords === 0
      && malformedJuzComparison.completeness.invalidIdRecords === 1,
    "does not match string chapter IDs or boolean Juz numbers",
  );

  const incompletePages: PageLookupResult[] = Array.from({ length: EXPECTED_PAGES }, (_, index) => {
    const pageNumber = index + 1;
    if (pageNumber === 1) {
      return { pageNumber, ok: true, attempts: 1, firstVerseKey: "1:1", lastVerseKey: "1:7" };
    }
    if (pageNumber === 2) {
      return { pageNumber, ok: false, attempts: 4, httpStatus: 503 };
    }
    return { pageNumber, ok: false, attempts: 0, notAttempted: true };
  });
  const pageAudit = auditPageRetrieval(incompletePages);
  check(
    !pageAudit.complete
      && pageAudit.attempted === 2
      && pageAudit.successful === 1
      && pageAudit.failed === 1
      && pageAudit.unattempted === EXPECTED_PAGES - 2,
    "keeps incomplete page retrieval from passing",
  );

  check(determineValidationStatus(0, true) === "PASS", "returns PASS when complete with zero discrepancies");
  check(determineValidationStatus(1, true) === "FAIL", "returns FAIL when a discrepancy exists");
  check(determineValidationStatus(1, false) === "FAIL", "returns FAIL when a confirmed discrepancy exists even if incomplete");
  check(determineValidationStatus(0, false) === "INCOMPLETE", "returns INCOMPLETE when data is incomplete with zero discrepancies");

  const [actualSurahs, actualJuzs, actualPageStarts] = await Promise.all([
    readJson<LocalSurah[]>("artifacts/mywirdy/src/data/surahs.json"),
    readJson<LocalJuz[]>("artifacts/mywirdy/src/data/juzs.json"),
    readJson<[number, number][]>("artifacts/mywirdy/src/data/mushaf-pages.json"),
  ]);
  const actualSurahIndexes = buildSurahIndexes(actualSurahs);
  const actualMappings = deriveLocalJuzMappings(actualJuzs, actualSurahIndexes.surahById);
  const actualPageRanges = getLocalPageRanges(actualPageStarts, actualSurahIndexes.surahById);
  const actualLocalChecks = localConsistency(
    actualSurahs,
    actualJuzs,
    actualPageStarts,
    actualPageRanges,
    actualMappings,
  );
  const actualFirstJuz = actualJuzs.find((juz) => juz.number === 1);
  const actualLastJuz = actualJuzs.find((juz) => juz.number === EXPECTED_JUZS);
  const firstActualRange = parseRange(actualMappings.get(1)?.["1"]);
  const lastActualRange = actualLastJuz
    ? parseRange(actualMappings.get(EXPECTED_JUZS)?.[String(actualLastJuz.endSurahId)])
    : undefined;
  check(
    Boolean(actualFirstJuz && firstActualRange?.startAyah === 1),
    "checks the actual local first Juz boundary",
  );
  check(
    Boolean(actualLastJuz && lastActualRange?.endAyah === actualLastJuz.endAyah),
    "checks the actual local last Juz boundary",
  );
  check(
    actualLocalChecks.totalAyahs === EXPECTED_AYAHS
      && actualLocalChecks.juzBoundariesCoverAllAyahs
      && actualLocalChecks.juzBoundaryMismatches.length === 0
      && actualLocalChecks.pageBoundariesCoverAllAyahs
      && actualLocalChecks.pageRangeMismatches.length === 0,
    "verifies local 114-Surah, 30-Juz, and 604-page coverage totals 6,236 Ayahs",
  );

  console.log(JSON.stringify({
    status: "LOCAL_TESTS_PASS",
    testsPassed,
    productionApiRequestsMade: 0,
  }));
}

if (process.argv.includes("--self-test")) {
  runLocalTests().catch((error: unknown) => {
    console.error(JSON.stringify({
      status: "LOCAL_TESTS_FAIL",
      errorType: error instanceof Error ? error.name : typeof error,
      errorMessage: error instanceof Error ? error.message : "Non-Error thrown",
    }));
    process.exitCode = 1;
  });
} else {
  main().catch((error: unknown) => {
    console.error(JSON.stringify({
      environment: "production",
      status: "INCOMPLETE",
      errorType: error instanceof Error ? error.name : typeof error,
    }));
    process.exitCode = 1;
  });
}
