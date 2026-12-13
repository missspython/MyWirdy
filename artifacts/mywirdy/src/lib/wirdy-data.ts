import surahData from "../data/surahs.json";
import juzData from "../data/juzs.json";
import mushafPagesData from "../data/mushaf-pages.json";

export type Surah = {
  id: number;
  name: string;
  arabic: string;
  verses: number;
  pageStart: number;
  pageEnd: number;
  translation: string;
};

export const SURAHS = surahData as Surah[];
export const MUSHAF_PAGES = mushafPagesData as [number, number][];
export const TOTAL_MUSHAF_PAGES = MUSHAF_PAGES.length;

const SURAH_BY_ID = new Map<number, Surah>(SURAHS.map((s) => [s.id, s]));

// Precompute the exact Ayah segments on each of the 604 Madinah Mushaf pages
export type PageSegment = { surahId: number; startAyah: number; endAyah: number };
export type MushafPageRange = {
  page: number;
  startSurahId: number;
  startAyah: number;
  endSurahId: number;
  endAyah: number;
  segments: PageSegment[];
};

const MUSHAF_PAGE_SEGMENTS: PageSegment[][] = MUSHAF_PAGES.map(([startS, startA], idx) => {
  let endS: number;
  let endA: number;
  if (idx + 1 < MUSHAF_PAGES.length) {
    const [nextS, nextA] = MUSHAF_PAGES[idx + 1];
    if (nextA > 1) {
      endS = nextS;
      endA = nextA - 1;
    } else {
      endS = nextS - 1;
      endA = SURAH_BY_ID.get(endS)!.verses;
    }
  } else {
    endS = 114;
    endA = SURAH_BY_ID.get(114)!.verses;
  }

  const segments: PageSegment[] = [];
  for (let s = startS; s <= endS; s += 1) {
    const surah = SURAH_BY_ID.get(s)!;
    segments.push({
      surahId: s,
      startAyah: s === startS ? startA : 1,
      endAyah: s === endS ? endA : surah.verses,
    });
  }
  return segments;
});

/**
 * Exact starting and ending Surah/Ayah references for a Madinah Mushaf page (1–604).
 */
export function getMushafPageRange(page: number): MushafPageRange {
  const clamped = Math.min(TOTAL_MUSHAF_PAGES, Math.max(1, Math.floor(page)));
  const segments = MUSHAF_PAGE_SEGMENTS[clamped - 1];
  const first = segments[0];
  const last = segments[segments.length - 1];
  return {
    page: clamped,
    startSurahId: first.surahId,
    startAyah: first.startAyah,
    endSurahId: last.surahId,
    endAyah: last.endAyah,
    segments,
  };
}

/**
 * Exact Madinah Mushaf (Uthmani Hafs, 604 pages) page number for any Surah and Ayah.
 */
export function getMushafPage(surahId: number, ayah: number): number {
  const surah = getSurah(surahId);
  const clamped = Math.min(surah.verses, Math.max(1, Math.floor(ayah)));
  let lo = 0;
  let hi = MUSHAF_PAGES.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [ms, ma] = MUSHAF_PAGES[mid];
    if (ms < surahId || (ms === surahId && ma <= clamped)) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans + 1;
}
export const JUZS = juzData as {
  number: number;
  endSurahId: number;
  endAyah: number;
  verseCount: number;
}[];

export type JuzRange = {
  number: number;
  startSurahId: number;
  startSurahName: string;
  startAyah: number;
  endSurahId: number;
  endSurahName: string;
  endAyah: number;
  verseCount: number;
  title: string;
  rangeLabel: string;
};

export function getJuzSchedule(): JuzRange[] {
  return JUZS.map((juz, index) => {
    let startSurahId = 1;
    let startAyah = 1;
    if (index > 0) {
      const prev = JUZS[index - 1];
      const prevSurah = getSurah(prev.endSurahId);
      if (prev.endAyah < prevSurah.verses) {
        startSurahId = prev.endSurahId;
        startAyah = prev.endAyah + 1;
      } else {
        startSurahId = prev.endSurahId + 1;
        startAyah = 1;
      }
    }
    const startSurah = getSurah(startSurahId);
    const endSurah = getSurah(juz.endSurahId);
    const paddedEnd = String(endSurah.id).padStart(2, "0");
    const paddedStart = String(startSurah.id).padStart(2, "0");
    const title =
      startSurahId === juz.endSurahId
        ? `${startSurah.name} (${paddedStart})`
        : juz.number === 1
          ? `Al-Fatihah & Al-Baqarah (${paddedEnd})`
          : `${startSurah.name} (${paddedStart}) – ${endSurah.name} (${paddedEnd})`;
    const rangeLabel =
      startSurahId === juz.endSurahId
        ? `${startSurah.name} ${startAyah}–${juz.endAyah}`
        : `${startSurah.name} ${startAyah} – ${endSurah.name} ${juz.endAyah}`;

    return {
      number: juz.number,
      startSurahId,
      startSurahName: startSurah.name,
      startAyah,
      endSurahId: juz.endSurahId,
      endSurahName: endSurah.name,
      endAyah: juz.endAyah,
      verseCount: juz.verseCount,
      title,
      rangeLabel,
    };
  });
}
export const TOTAL_AYAHS = SURAHS.reduce((total, surah) => total + surah.verses, 0);
export const PORTION_NAMES = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];
export const DEFAULT_PORTIONS = [4, 4, 4, 4, 4];
export const EXTRA_PAGE_DAYS = [6, 13, 20, 27];

export type ReadingEntry = {
  id: string;
  surahId: number;
  ayah: number;
  page: number | null;
  date: string;
  notes: string;
  salatKey?: string;
  /** Segment identity lets recalculated plans count only new Salah entries. */
  readingPlanSegmentId?: string;
  juzNumber?: number;
  pagesLogged?: number;
  youtubeUrl?: string;
  youtubeSeconds?: number | null;
  mp3Source?: string;
  mp3Minutes?: number | null;
};

export type AudioBookmark = {
  id: string;
  type: "youtube" | "audio";
  source: string;
  reciter: string;
  surahId: number;
  ayah: number | null;
  seconds: number;
  notes: string;
};

export type ReadingPlanSelection = {
  scheduleId: "29-day-surah" | "monthly-juz" | "7-day-quran" | "custom";
  scheduleType: "surah-grouped" | "juz-by-juz" | "weekly-surah" | "custom";
  startDate: string;
  durationDays: number;
  completions: number;
  /** Present only for a page-based plan recalculated from the current position. */
  remainingPages?: number;
  /** First physical Mushaf page to read for the recalculated segment (1–604). */
  startPage?: number;
  /** Cumulative pages read before the recalculated segment began. */
  completedPagesBeforePlan?: number;
  /** Isolates new Salah progress from existing version-1 history. */
  segmentId?: string;
  /** Existing Salah pages by slot, used to exclude historical reading from new progress. */
  baselineSalatPages?: Record<string, number>;
};

export type WirdyData = {
  version: 1;
  readingEntries: ReadingEntry[];
  audioBookmarks: AudioBookmark[];
  /** Optional to preserve compatibility with existing version-1 saves and backups. */
  readingPlan?: ReadingPlanSelection;
  goalStartDate: string | null;
  portionTargets: number[];
  portionChecks: Record<string, boolean[]>;
  portionPages?: Record<string, number[]>;
  juzCompleted?: number[];
  reminderEnabled?: boolean;
  reminderTime?: string;
};

export const EMPTY_DATA: WirdyData = {
  version: 1,
  readingEntries: [],
  audioBookmarks: [],
  goalStartDate: null,
  portionTargets: [...DEFAULT_PORTIONS],
  portionChecks: {},
  portionPages: {},
  reminderEnabled: false,
  reminderTime: "06:00",
};

export function getSurah(surahId: number): Surah {
  const surah = SURAHS.find((item) => item.id === surahId);
  if (!surah) throw new Error(`Surah ${surahId} was not found in the Quran dataset.`);
  return surah;
}

export function getSurahProgress(entries: ReadingEntry[]) {
  // Surah bars reflect the same single current reading position as the 604-page
  // tally. Treat the Quran as a continuous sequence: every Surah before the
  // current location is complete, the current Surah is partial, and later
  // Surahs are not started. This keeps Juz, Salat, Ayah, and page inputs aligned.
  const latest = getLatestReadingEntry(entries);

  return SURAHS.map((surah) => {
    const completed = !latest || surah.id > latest.surahId
      ? 0
      : surah.id < latest.surahId
        ? surah.verses
        : Math.min(latest.ayah, surah.verses);
    return {
      ...surah,
      completed,
      remaining: surah.verses - completed,
      percentage: (completed / surah.verses) * 100,
      status:
        completed === 0
          ? "Not started"
          : completed === surah.verses
            ? "Completed"
            : "In progress",
    };
  });
}

export function getOverallProgress(entries: ReadingEntry[]) {
  const surahs = getSurahProgress(entries);
  const completedAyahs = surahs.reduce((total, surah) => total + surah.completed, 0);
  const completedSurahs = surahs.filter((surah) => surah.completed === surah.verses).length;
  const completedJuzs = JUZS.filter((juz) =>
    surahs
      .filter((surah) => surah.id < juz.endSurahId)
      .every((surah) => surah.completed === surah.verses)
    && (surahs.find((surah) => surah.id === juz.endSurahId)?.completed ?? 0) >= juz.endAyah,
  ).length;
  const completedBySurah = new Map<number, number>(
    surahs.map((surah) => [surah.id, surah.completed]),
  );
  let calculatedPages = 0;
  for (const segments of MUSHAF_PAGE_SEGMENTS) {
    let pageTotalAyahs = 0;
    let pageCompletedAyahs = 0;
    for (const seg of segments) {
      const segCount = seg.endAyah - seg.startAyah + 1;
      pageTotalAyahs += segCount;
      const doneInSurah = completedBySurah.get(seg.surahId) ?? 0;
      if (doneInSurah >= seg.startAyah) {
        pageCompletedAyahs += Math.min(doneInSurah, seg.endAyah) - seg.startAyah + 1;
      }
    }
    if (pageTotalAyahs > 0 && pageCompletedAyahs > 0) {
      calculatedPages += pageCompletedAyahs / pageTotalAyahs;
    }
  }
  const pagesCompleted = Math.min(604, Math.round(calculatedPages));
  const totalMp3Minutes = entries.reduce((sum, entry) => sum + (entry.mp3Minutes ?? 0), 0);

  return {
    surahs,
    completedAyahs,
    remainingAyahs: TOTAL_AYAHS - completedAyahs,
    percentage: (completedAyahs / TOTAL_AYAHS) * 100,
    completedSurahs,
    remainingSurahs: SURAHS.length - completedSurahs,
    completedJuzs,
    pagesCompleted,
    totalMp3Minutes,
  };
}

export function getStreaks(entries: ReadingEntry[], additionalActivityDates: string[] = []) {
  const dates = [...new Set([...entries.map((entry) => entry.date), ...additionalActivityDates])].sort();
  if (dates.length === 0) return { current: 0, longest: 0 };
  const dateNumbers = dates.map(dateToDayNumber);
  let longest = 1;
  let run = 1;
  for (let index = 1; index < dateNumbers.length; index += 1) {
    if (dateNumbers[index] === dateNumbers[index - 1] + 1) run += 1;
    else run = 1;
    longest = Math.max(longest, run);
  }

  const today = localDateString();
  const todayNumber = dateToDayNumber(today);
  const lastDate = dateNumbers.at(-1) ?? 0;
  let current = lastDate >= todayNumber - 1 ? 1 : 0;
  if (current) {
    for (let index = dateNumbers.length - 2; index >= 0; index -= 1) {
      if (dateNumbers[index] === dateNumbers[index + 1] - 1) current += 1;
      else break;
    }
  }
  return { current, longest: Math.max(longest, current) };
}

export function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dateToDayNumber(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return Math.floor(Date.UTC(year, month - 1, day) / 86400000);
}

function isValidDateString(date: unknown): date is string {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === day;
}

export function getPlanDay(startDate: string | null, date = new Date()) {
  if (!startDate) return null;
  const difference = dateToDayNumber(localDateString(date)) - dateToDayNumber(startDate);
  if (difference < 0 || difference > 29) return null;
  return difference + 1;
}

export function getPlanPhase(startDate: string | null, date = new Date()) {
  if (!startDate) return "not-configured";
  const difference = dateToDayNumber(localDateString(date)) - dateToDayNumber(startDate);
  if (difference < 0) return "upcoming";
  if (difference > 29) return "complete";
  return "active";
}

export function getPortionTargets(
  baseTargets: number[],
  planDay: number | null,
): number[] {
  const targets = baseTargets.length === PORTION_NAMES.length
    ? [...baseTargets]
    : [...DEFAULT_PORTIONS];
  if (planDay !== null && EXTRA_PAGE_DAYS.includes(planDay - 1)) {
    const extraIndex = EXTRA_PAGE_DAYS.indexOf(planDay - 1);
    targets[extraIndex] += 1;
  }
  return targets;
}

export function getEntryPage(entry: ReadingEntry): number {
  return getMushafPage(entry.surahId, entry.ayah);
}

export function getLatestReadingEntry(entries: ReadingEntry[]): ReadingEntry | undefined {
  if (entries.length === 0) return undefined;
  return [...entries].sort((a, b) => b.date.localeCompare(a.date))[0];
}

type PlanSalatContribution = { date: string; index: number; pages: number };

function getPlanSalatContributions(
  entries: ReadingEntry[],
  plan: ReadingPlanSelection,
): Map<string, PlanSalatContribution> {
  const pagesBySalatKey = new Map<string, PlanSalatContribution>();
  for (const entry of entries) {
    if (!entry.salatKey || entry.date < plan.startDate) continue;
    const [keyDate, rawIndex] = entry.salatKey.split(":");
    const index = Number(rawIndex);
    if (
      keyDate !== entry.date
      || !Number.isInteger(index)
      || index < 0
      || index >= PORTION_NAMES.length
    ) continue;

    const currentPages = Number.isSafeInteger(entry.pagesLogged) && (entry.pagesLogged ?? -1) >= 0
      ? entry.pagesLogged ?? 0
      : 0;
    const previous = pagesBySalatKey.get(entry.salatKey);
    const maxPages = Math.max(previous?.pages ?? 0, currentPages);
    let countedPages = maxPages;

    if (plan.segmentId) {
      const baselinePages = plan.baselineSalatPages?.[entry.salatKey];
      if (baselinePages !== undefined) {
        countedPages = Math.max(0, maxPages - baselinePages);
      } else if (entry.readingPlanSegmentId !== plan.segmentId) {
        countedPages = 0;
      }
    }

    pagesBySalatKey.set(entry.salatKey, {
      date: entry.date,
      index,
      pages: countedPages,
    });
  }
  return pagesBySalatKey;
}

/** Capture existing Salah entries so a new schedule segment never counts them again. */
export function getBaselineSalatPages(entries: ReadingEntry[]): Record<string, number> {
  const pagesBySalatKey: Record<string, number> = {};
  for (const entry of entries) {
    const [keyDate, rawIndex] = entry.salatKey?.split(":") ?? [];
    const index = Number(rawIndex);
    if (
      !entry.salatKey
      || keyDate !== entry.date
      || !isValidDateString(keyDate)
      || !Number.isInteger(index)
      || index < 0
      || index >= PORTION_NAMES.length
      || !Number.isSafeInteger(entry.pagesLogged)
      || (entry.pagesLogged ?? -1) < 0
    ) continue;
    pagesBySalatKey[entry.salatKey] = Math.max(
      pagesBySalatKey[entry.salatKey] ?? 0,
      entry.pagesLogged ?? 0,
    );
  }
  return pagesBySalatKey;
}

/**
 * Count actual pages in the active plan segment. Legacy plans retain their original
 * date-based behavior; recalculated plans count only pages beyond their saved baseline.
 */
export function getReadingPlanPagesLogged(
  data: Pick<WirdyData, "readingEntries" | "readingPlan">,
): number {
  const plan = data.readingPlan;
  if (!plan) return 0;
  return [...getPlanSalatContributions(data.readingEntries, plan).values()].reduce(
    (sum, event) => Math.min(Number.MAX_SAFE_INTEGER, sum + event.pages),
    0,
  );
}

export function getCumulativeReadingPlanPagesLogged(
  data: Pick<WirdyData, "readingEntries" | "readingPlan">,
): number {
  if (!data.readingPlan) return 0;
  return Math.min(
    Number.MAX_SAFE_INTEGER,
    (data.readingPlan.completedPagesBeforePlan ?? 0) + getReadingPlanPagesLogged(data),
  );
}

function getPlanPagesBeforeSalatEntry(
  entries: ReadingEntry[],
  plan: ReadingPlanSelection,
  date: string,
  portionIndex: number,
): number {
  return [...getPlanSalatContributions(entries, plan).values()].reduce((sum, event) => {
    const occursBefore = event.date < date
      || (event.date === date && event.index < portionIndex);
    return Math.min(Number.MAX_SAFE_INTEGER, sum + (occursBefore ? event.pages : 0));
  }, 0);
}

function getPlanStartingPage(entries: ReadingEntry[], plan: ReadingPlanSelection): number {
  if (plan.startPage !== undefined) {
    return plan.startPage === 1 ? TOTAL_MUSHAF_PAGES : plan.startPage - 1;
  }
  const planStartDate = plan.startDate;
  const firstPlanSalat = entries
    .flatMap((entry) => {
      if (!entry.salatKey || entry.date < planStartDate) return [];
      const [keyDate, rawIndex] = entry.salatKey.split(":");
      const index = Number(rawIndex);
      if (
        keyDate !== entry.date
        || !Number.isInteger(index)
        || index < 0
        || index >= PORTION_NAMES.length
        || !Number.isSafeInteger(entry.pagesLogged)
        || (entry.pagesLogged ?? -1) < 0
      ) return [];
      return [{ entry, index }];
    })
    .sort((a, b) => a.entry.date.localeCompare(b.entry.date) || a.index - b.index)[0];

  if (firstPlanSalat) {
    const endPage = getEntryPage(firstPlanSalat.entry);
    const startPage = endPage - (firstPlanSalat.entry.pagesLogged ?? 0);
    const normalizedStart = ((startPage % TOTAL_MUSHAF_PAGES) + TOTAL_MUSHAF_PAGES)
      % TOTAL_MUSHAF_PAGES;
    const latestBeforePlan = getLatestReadingEntry(
      entries.filter((entry) => entry.date < planStartDate),
    );
    return normalizedStart === 0 && latestBeforePlan && getEntryPage(latestBeforePlan) === TOTAL_MUSHAF_PAGES
      ? TOTAL_MUSHAF_PAGES
      : normalizedStart;
  }

  const latestBeforePlan = getLatestReadingEntry(
    entries.filter((entry) => entry.date < planStartDate),
  );
  return latestBeforePlan ? getEntryPage(latestBeforePlan) : 0;
}

function planCanWrapMushaf(plan: ReadingPlanSelection | undefined): boolean {
  if (!plan) return false;
  if (plan.remainingPages !== undefined) {
    return true;
  }
  return plan.completions > 1;
}

export function applySalatReadingChange(
  current: WirdyData,
  date: string,
  portionIndex: number,
  nextChecked: boolean,
  requestedPages: number,
  defaultTargets: number[],
): { nextData: WirdyData; resultingPage: number; actualPages: number } {
  const wrapsKhatms = planCanWrapMushaf(current.readingPlan);
  const maxSessionPages = wrapsKhatms ? Number.MAX_SAFE_INTEGER : TOTAL_MUSHAF_PAGES;
  const clampedRequested = Math.min(maxSessionPages, Math.max(0, Math.floor(requestedPages)));
  const pageAfterReading = (startPage: number, pages: number) => {
    const pageOffset = ((pages % TOTAL_MUSHAF_PAGES) + TOTAL_MUSHAF_PAGES) % TOTAL_MUSHAF_PAGES;
    return (
      ((startPage % TOTAL_MUSHAF_PAGES) + pageOffset - 1 + TOTAL_MUSHAF_PAGES)
        % TOTAL_MUSHAF_PAGES
    ) + 1;
  };
  const currentChecks = current.portionChecks[date] ?? [false, false, false, false, false];
  const currentPagesArr = current.portionPages?.[date]
    ? [...current.portionPages[date]]
    : [...defaultTargets];
  const wasChecked = Boolean(currentChecks[portionIndex]);
  const salatKey = `${date}:${portionIndex}`;
  const portionName = PORTION_NAMES[portionIndex] ?? "Salat";

  const nextChecks = [...currentChecks];
  const nextPagesArr = [...currentPagesArr];

  const shiftSubsequentSalatEntries = (
    entries: ReadingEntry[],
    upToExclusive: number,
    delta: number,
  ): ReadingEntry[] => {
    if (delta === 0) return entries;
    const updated = [...entries];
    // Entries are stored newest-first; walk backward from just before the edited entry toward index 0
    for (let i = upToExclusive - 1; i >= 0; i -= 1) {
      const entry = updated[i];
      if (entry.date !== date || !entry.salatKey) {
        // Stop shifting once we hit an explicit manual bookmark or another date
        break;
      }
      const shiftedPage = wrapsKhatms
        ? pageAfterReading(getEntryPage(entry), delta)
        : Math.min(TOTAL_MUSHAF_PAGES, Math.max(1, getEntryPage(entry) + delta));
      const range = getMushafPageRange(shiftedPage);
      updated[i] = {
        ...entry,
        surahId: range.endSurahId,
        ayah: range.endAyah,
        page: shiftedPage,
      };
    }
    return updated;
  };

  // Case 1: Unticking (or lowering a ticked prayer to 0 pages)
  if (!nextChecked || clampedRequested === 0) {
    nextChecks[portionIndex] = false;
    nextPagesArr[portionIndex] = clampedRequested === 0 && wasChecked ? 0 : currentPagesArr[portionIndex];

    const entryIdx = current.readingEntries.findIndex((entry) => entry.salatKey === salatKey);
    let nextEntries = current.readingEntries;
    if (entryIdx !== -1) {
      const removed = current.readingEntries[entryIdx];
      const removedPages = removed.pagesLogged ?? currentPagesArr[portionIndex] ?? 0;
      const shifted = shiftSubsequentSalatEntries(current.readingEntries, entryIdx, -removedPages);
      nextEntries = shifted.filter((_, idx) => idx !== entryIdx);
    }

    const latestAfter = getLatestReadingEntry(nextEntries);
    return {
      nextData: {
        ...current,
        readingEntries: nextEntries,
        portionChecks: { ...current.portionChecks, [date]: nextChecks },
        portionPages: { ...(current.portionPages ?? {}), [date]: nextPagesArr },
      },
      resultingPage: latestAfter ? getEntryPage(latestAfter) : 0,
      actualPages: 0,
    };
  }

  // Case 2: Updating pages of an already-ticked prayer
  if (wasChecked) {
    const entryIdx = current.readingEntries.findIndex((entry) => entry.salatKey === salatKey);
    if (entryIdx !== -1) {
      const existing = current.readingEntries[entryIdx];
      const prevLogged = existing.pagesLogged ?? currentPagesArr[portionIndex] ?? 0;
      const existingPage = getEntryPage(existing);
      const basePage = Math.max(0, existingPage - prevLogged);
      const planPagesBefore = wrapsKhatms && current.readingPlan
        ? getPlanPagesBeforeSalatEntry(
            current.readingEntries,
            current.readingPlan,
            date,
            portionIndex,
          )
        : 0;
      const planStartingPage = wrapsKhatms && current.readingPlan
        ? getPlanStartingPage(current.readingEntries, current.readingPlan)
        : 0;
      const isBaselineEntry = Boolean(
        current.readingPlan?.segmentId
        && existing.readingPlanSegmentId !== current.readingPlan.segmentId,
      );
      const nextPage = wrapsKhatms
        ? pageAfterReading(
            isBaselineEntry ? basePage : planStartingPage,
            (isBaselineEntry ? 0 : planPagesBefore) + clampedRequested,
          )
        : Math.min(TOTAL_MUSHAF_PAGES, Math.max(1, basePage + clampedRequested));
      const actualPages = wrapsKhatms
        ? clampedRequested
        : Math.max(1, nextPage - basePage);
      const delta = wrapsKhatms
        ? clampedRequested - prevLogged
        : nextPage - existingPage;
      const range = getMushafPageRange(nextPage);

      let nextEntries = shiftSubsequentSalatEntries(current.readingEntries, entryIdx, delta);
      nextEntries[entryIdx] = {
        ...existing,
        surahId: range.endSurahId,
        ayah: range.endAyah,
        page: nextPage,
        pagesLogged: actualPages,
        notes: `${portionName} · ${actualPages} ${actualPages === 1 ? "page" : "pages"}`,
      };
      nextChecks[portionIndex] = true;
      nextPagesArr[portionIndex] = actualPages;

      const latestAfter = getLatestReadingEntry(nextEntries);
      return {
        nextData: {
          ...current,
          readingEntries: nextEntries,
          portionChecks: { ...current.portionChecks, [date]: nextChecks },
          portionPages: { ...(current.portionPages ?? {}), [date]: nextPagesArr },
        },
        resultingPage: latestAfter ? getEntryPage(latestAfter) : nextPage,
        actualPages,
      };
    }
  }

  // Case 3: Newly ticking a prayer
  const latest = getLatestReadingEntry(current.readingEntries);
  const startPage = latest ? getEntryPage(latest) : 0;
  const targetPage = wrapsKhatms
    ? pageAfterReading(startPage, clampedRequested)
    : Math.min(TOTAL_MUSHAF_PAGES, startPage + clampedRequested);
  const actualPages = wrapsKhatms
    ? clampedRequested
    : Math.max(0, targetPage - startPage);

  if (targetPage < 1 || actualPages === 0) {
    return {
      nextData: current,
      resultingPage: startPage,
      actualPages: 0,
    };
  }

  const range = getMushafPageRange(targetPage);
  const newEntry: ReadingEntry = {
    id: newId(),
    surahId: range.endSurahId,
    ayah: range.endAyah,
    page: targetPage,
    date,
    salatKey,
    pagesLogged: actualPages,
    notes: `${portionName} · ${actualPages} ${actualPages === 1 ? "page" : "pages"}`,
    ...(current.readingPlan?.segmentId
      ? { readingPlanSegmentId: current.readingPlan.segmentId }
      : {}),
  };

  nextChecks[portionIndex] = true;
  nextPagesArr[portionIndex] = actualPages;

  const nextEntries = [
    newEntry,
    ...current.readingEntries.filter((entry) => entry.salatKey !== salatKey),
  ];

  return {
    nextData: {
      ...current,
      readingEntries: nextEntries,
      portionChecks: { ...current.portionChecks, [date]: nextChecks },
      portionPages: { ...(current.portionPages ?? {}), [date]: nextPagesArr },
    },
    resultingPage: targetPage,
    actualPages,
  };
}

/**
 * Tick or untick a Juz. Ticking moves the shared position to the Juz's final Ayah/page
 * only when that is further than the current position, so ticking an earlier Juz never
 * pushes the 604-page tally backwards. Unticking removes that Juz's position entry.
 */
export function toggleJuzCompletion(
  current: WirdyData,
  juz: { number: number; endSurahId: number; endAyah: number },
  date: string,
): { nextData: WirdyData; completed: boolean; resultingPage: number; moved: boolean } {
  const done = current.juzCompleted ?? [];
  const isDone = done.includes(juz.number);

  if (isDone) {
    const nextEntries = current.readingEntries.filter((e) => e.juzNumber !== juz.number);
    const latest = getLatestReadingEntry(nextEntries);
    return {
      nextData: {
        ...current,
        readingEntries: nextEntries,
        juzCompleted: done.filter((n) => n !== juz.number),
      },
      completed: false,
      resultingPage: latest ? getEntryPage(latest) : 0,
      moved: nextEntries.length !== current.readingEntries.length,
    };
  }

  const endPage = getMushafPage(juz.endSurahId, juz.endAyah);
  const latest = getLatestReadingEntry(current.readingEntries);
  const currentPage = latest ? getEntryPage(latest) : 0;
  const moved = endPage > currentPage;
  const nextEntries = moved
    ? [
        {
          id: newId(),
          surahId: juz.endSurahId,
          ayah: juz.endAyah,
          page: endPage,
          date,
          juzNumber: juz.number,
          notes: `Completed Juz ${juz.number}`,
        } satisfies ReadingEntry,
        ...current.readingEntries,
      ]
    : current.readingEntries;

  return {
    nextData: {
      ...current,
      readingEntries: nextEntries,
      juzCompleted: [...done, juz.number].sort((a, b) => a - b),
    },
    completed: true,
    resultingPage: moved ? endPage : currentPage,
    moved,
  };
}

export function getGoalPagesCompleted(data: WirdyData) {
  return Object.entries(data.portionChecks).reduce((total, [date, checks]) => {
    const day = getPlanDay(data.goalStartDate, new Date(`${date}T12:00:00`));
    const targets = getPortionTargets(data.portionTargets, day);
    const customPages = data.portionPages?.[date];
    return total + checks.reduce((subtotal, isComplete, index) => (
      subtotal + (isComplete ? (customPages?.[index] ?? targets[index] ?? 0) : 0)
    ), 0);
  }, 0);
}

export function getGoalTotalPages(data: WirdyData) {
  const dailyTarget = data.portionTargets.reduce((total, pages) => total + pages, 0);
  return dailyTarget * 30 + (data.goalStartDate ? EXTRA_PAGE_DAYS.length : 0);
}

export type Milestone = {
  id: string;
  label: string;
  description: string;
  gems: number;
  earned: boolean;
  special?: boolean;
};

export function calculateMilestones(entries: ReadingEntry[]) {
  const progress = getOverallProgress(entries);
  const milestones: Milestone[] = [
    { id: "first-entry", label: "First reading logged", description: "Began your Ramadan Quran journey", gems: 1, earned: entries.length > 0 },
    { id: "first-surah", label: "First Surah completed", description: "Finished your first complete Surah", gems: 1, earned: progress.completedSurahs >= 1 },
    { id: "five-surahs", label: "5 Surahs completed", description: "Steady, meaningful consistency", gems: 2, earned: progress.completedSurahs >= 5 },
    { id: "ten-surahs", label: "10 Surahs completed", description: "Ten Surahs read in full", gems: 3, earned: progress.completedSurahs >= 10 },
    { id: "quarter", label: "25% Quran completed", description: "A quarter of the Quran reached", gems: 2, earned: progress.percentage >= 25, special: true },
    { id: "fifteen-juz", label: "15 Juz completed", description: "Halfway through the 30 Juz", gems: 5, earned: progress.completedJuzs >= 15, special: true },
    { id: "halfway", label: "50% Quran completed", description: "Halfway through all 6,236 Ayahs", gems: 3, earned: progress.percentage >= 50, special: true },
    { id: "three-quarters", label: "75% Quran completed", description: "Three-quarters of the Quran completed", gems: 4, earned: progress.percentage >= 75, special: true },
    { id: "completion", label: "100% Quran completed", description: "Completed the entire Quran", gems: 5, earned: progress.percentage >= 100, special: true },
  ];
  return {
    milestones,
    gems: milestones.reduce((total, milestone) => total + (milestone.earned ? milestone.gems : 0), 0),
  };
}

export function parseTimestampToSeconds(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const parts = trimmed.split(":").map((part) => part.trim());
  if (parts.length < 2 || parts.length > 3) return null;
  if (parts.some((part) => !/^\d+$/.test(part))) return null;
  const nums = parts.map(Number);
  if (nums.length === 2) {
    const [mins, secs] = nums;
    if (secs > 59) return null;
    return mins * 60 + secs;
  }
  const [hrs, mins, secs] = nums;
  if (mins > 59 || secs > 59) return null;
  return hrs * 3600 + mins * 60 + secs;
}

export function formatSecondsToTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return [hours, minutes, seconds].map((value) => String(value).padStart(2, "0")).join(":");
  }
  return [minutes, seconds].map((value) => String(value).padStart(2, "0")).join(":");
}

export function isValidYouTubeUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim());
    return ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(url.hostname);
  } catch {
    return false;
  }
}

export function buildYouTubeTimestampUrl(raw: string, seconds: number | null | undefined): string | null {
  if (!isValidYouTubeUrl(raw)) return null;
  const url = new URL(raw.trim());
  if (typeof seconds === "number" && seconds > 0) {
    url.searchParams.set("t", `${Math.floor(seconds)}s`);
  }
  return url.toString();
}

export function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function isValidWirdyData(value: unknown): value is WirdyData {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<WirdyData>;
  if (
    candidate.version !== 1
    || !Array.isArray(candidate.readingEntries)
    || !Array.isArray(candidate.audioBookmarks)
    || !Array.isArray(candidate.portionTargets)
    || candidate.portionTargets.length !== PORTION_NAMES.length
    || !candidate.portionTargets.every((pages) => Number.isInteger(pages) && pages >= 0 && pages <= 99)
    || candidate.portionTargets.reduce((sum, pages) => sum + pages, 0) === 0
    || !candidate.portionChecks
    || typeof candidate.portionChecks !== "object"
    || (candidate.goalStartDate !== null && !isValidDateString(candidate.goalStartDate))
  ) return false;

  const validReadingPlan = candidate.readingPlan === undefined || (() => {
    const plan = candidate.readingPlan;
    if (!plan || typeof plan !== "object" || Array.isArray(plan)) return false;

    const scheduleTypes = {
      "29-day-surah": "surah-grouped",
      "monthly-juz": "juz-by-juz",
      "7-day-quran": "weekly-surah",
      custom: "custom",
    } as const;
    const expectedType = scheduleTypes[plan.scheduleId as keyof typeof scheduleTypes];
    if (
      !expectedType
      || plan.scheduleType !== expectedType
      || !isValidDateString(plan.startDate)
      || !Number.isSafeInteger(plan.durationDays)
      || plan.durationDays < 1
      || !Number.isSafeInteger(plan.completions)
      || plan.completions < 1
      || !Number.isSafeInteger(TOTAL_MUSHAF_PAGES * plan.completions)
      || !Number.isSafeInteger(TOTAL_MUSHAF_PAGES * plan.completions * plan.durationDays)
    ) {
      return false;
    }

    const hasRemainingPlanFields = plan.remainingPages !== undefined
      || plan.startPage !== undefined
      || plan.completedPagesBeforePlan !== undefined
      || plan.segmentId !== undefined
      || plan.baselineSalatPages !== undefined;
    if (hasRemainingPlanFields) {
      if (
        plan.durationDays > 10_000
        || !Number.isSafeInteger(plan.remainingPages)
        || (plan.remainingPages ?? 0) < 1
        || !Number.isInteger(plan.startPage)
        || (plan.startPage ?? 0) < 1
        || (plan.startPage ?? TOTAL_MUSHAF_PAGES + 1) > TOTAL_MUSHAF_PAGES
        || !Number.isSafeInteger(plan.completedPagesBeforePlan)
        || (plan.completedPagesBeforePlan ?? -1) < 0
        || !Number.isSafeInteger((plan.completedPagesBeforePlan ?? 0) + (plan.remainingPages ?? 0))
        || typeof plan.segmentId !== "string"
        || plan.segmentId.length === 0
        || !plan.baselineSalatPages
        || typeof plan.baselineSalatPages !== "object"
        || Array.isArray(plan.baselineSalatPages)
        || Object.entries(plan.baselineSalatPages).some(([key, pages]) =>
          !/^\d{4}-\d{2}-\d{2}:[0-4]$/.test(key)
          || !isValidDateString(key.slice(0, 10))
          || !Number.isSafeInteger(pages)
          || pages < 0
        )
      ) return false;
    }

    if (plan.scheduleId === "29-day-surah") {
      return plan.durationDays === 29 && plan.completions === 1;
    }
    if (plan.scheduleId === "monthly-juz") {
      return plan.durationDays === 30 && plan.completions === 1;
    }
    if (plan.scheduleId === "7-day-quran") {
      return plan.durationDays === 7 && plan.completions === 1;
    }
    return plan.scheduleId === "custom";
  })();

  const validReadingEntries = candidate.readingEntries.every((entry) =>
    Boolean(entry)
    && typeof entry.id === "string"
    && Number.isInteger(entry.surahId)
    && entry.surahId >= 1
    && entry.surahId <= SURAHS.length
    && Number.isInteger(entry.ayah)
    && entry.ayah >= 1
    && entry.ayah <= getSurah(entry.surahId).verses
    && (entry.page === null || (Number.isInteger(entry.page) && entry.page >= 1 && entry.page <= 604))
    && isValidDateString(entry.date)
    && typeof entry.notes === "string"
    && (entry.salatKey === undefined || typeof entry.salatKey === "string")
    && (entry.readingPlanSegmentId === undefined || (typeof entry.readingPlanSegmentId === "string" && entry.readingPlanSegmentId.length > 0))
    && (entry.juzNumber === undefined || (Number.isInteger(entry.juzNumber) && entry.juzNumber >= 1 && entry.juzNumber <= 30))
    && (entry.pagesLogged === undefined || (Number.isSafeInteger(entry.pagesLogged) && entry.pagesLogged >= 0))
    && (entry.youtubeUrl === undefined || typeof entry.youtubeUrl === "string")
    && (entry.youtubeSeconds === undefined || entry.youtubeSeconds === null || (Number.isInteger(entry.youtubeSeconds) && entry.youtubeSeconds >= 0))
    && (entry.mp3Source === undefined || typeof entry.mp3Source === "string")
    && (entry.mp3Minutes === undefined || entry.mp3Minutes === null || (typeof entry.mp3Minutes === "number" && entry.mp3Minutes >= 0)),
  );
  const validBookmarks = candidate.audioBookmarks.every((bookmark) =>
    Boolean(bookmark)
    && typeof bookmark.id === "string"
    && (bookmark.type === "youtube" || bookmark.type === "audio")
    && typeof bookmark.source === "string"
    && typeof bookmark.reciter === "string"
    && Number.isInteger(bookmark.surahId)
    && bookmark.surahId >= 1
    && bookmark.surahId <= SURAHS.length
    && (bookmark.ayah === null || (Number.isInteger(bookmark.ayah) && bookmark.ayah >= 1 && bookmark.ayah <= getSurah(bookmark.surahId).verses))
    && Number.isInteger(bookmark.seconds)
    && bookmark.seconds >= 0
    && typeof bookmark.notes === "string",
  );
  const validChecks = Object.values(candidate.portionChecks).every((checks) =>
    Array.isArray(checks)
    && checks.length === PORTION_NAMES.length
    && checks.every((checked) => typeof checked === "boolean"),
  );
  const validPortionPages = candidate.portionPages === undefined || (
    Boolean(candidate.portionPages)
    && typeof candidate.portionPages === "object"
    && Object.values(candidate.portionPages).every((pages) =>
      Array.isArray(pages)
      && pages.length === PORTION_NAMES.length
       && pages.every((count) => Number.isSafeInteger(count) && count >= 0),
    )
  );

  const validJuzCompleted = candidate.juzCompleted === undefined || (
    Array.isArray(candidate.juzCompleted)
    && candidate.juzCompleted.every((n) => Number.isInteger(n) && n >= 1 && n <= 30)
  );

  return validReadingPlan
    && validReadingEntries
    && validBookmarks
    && validChecks
    && validPortionPages
    && validJuzCompleted;
}
