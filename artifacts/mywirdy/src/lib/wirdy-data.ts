import surahData from "../data/surahs.json";
import juzData from "../data/juzs.json";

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
export const JUZS = juzData as { number: number; endSurahId: number; endAyah: number }[];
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

export type WirdyData = {
  version: 1;
  readingEntries: ReadingEntry[];
  audioBookmarks: AudioBookmark[];
  goalStartDate: string | null;
  portionTargets: number[];
  portionChecks: Record<string, boolean[]>;
};

export const EMPTY_DATA: WirdyData = {
  version: 1,
  readingEntries: [],
  audioBookmarks: [],
  goalStartDate: null,
  portionTargets: [...DEFAULT_PORTIONS],
  portionChecks: {},
};

export function getSurah(surahId: number): Surah {
  const surah = SURAHS.find((item) => item.id === surahId);
  if (!surah) throw new Error(`Surah ${surahId} was not found in the Quran dataset.`);
  return surah;
}

export function getSurahProgress(entries: ReadingEntry[]) {
  const lastAyahBySurah = new Map<number, number>();
  for (const entry of entries) {
    lastAyahBySurah.set(
      entry.surahId,
      Math.max(lastAyahBySurah.get(entry.surahId) ?? 0, entry.ayah),
    );
  }

  return SURAHS.map((surah) => {
    const completed = Math.min(lastAyahBySurah.get(surah.id) ?? 0, surah.verses);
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
  const pagesCompleted = Math.max(0, ...entries.map((entry) => entry.page ?? 0));

  return {
    surahs,
    completedAyahs,
    remainingAyahs: TOTAL_AYAHS - completedAyahs,
    percentage: (completedAyahs / TOTAL_AYAHS) * 100,
    completedSurahs,
    remainingSurahs: SURAHS.length - completedSurahs,
    completedJuzs,
    pagesCompleted,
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

export function getGoalPagesCompleted(data: WirdyData) {
  return Object.entries(data.portionChecks).reduce((total, [date, checks]) => {
    const day = getPlanDay(data.goalStartDate, new Date(`${date}T12:00:00`));
    if (day === null) return total;
    const targets = getPortionTargets(data.portionTargets, day);
    return total + checks.reduce((subtotal, isComplete, index) => (
      subtotal + (isComplete ? targets[index] ?? 0 : 0)
    ), 0);
  }, 0);
}

export function getGoalTotalPages(data: WirdyData) {
  const dailyTarget = data.portionTargets.reduce((total, pages) => total + pages, 0);
  return dailyTarget * 30 + EXTRA_PAGE_DAYS.length;
}

export function calculateMilestones(entries: ReadingEntry[]) {
  const progress = getOverallProgress(entries);
  const milestones: { id: string; label: string; gems: number; earned: boolean; special?: boolean }[] = [
    { id: "first-entry", label: "First reading entry", gems: 1, earned: entries.length > 0 },
    { id: "first-surah", label: "First Surah completed", gems: 1, earned: progress.completedSurahs >= 1 },
    { id: "five-surahs", label: "5 Surahs completed", gems: 2, earned: progress.completedSurahs >= 5 },
    { id: "ten-surahs", label: "10 Surahs completed", gems: 3, earned: progress.completedSurahs >= 10 },
    { id: "fifteen-juz", label: "15 Juz completed", gems: 5, earned: progress.completedJuzs >= 15 },
    { id: "halfway", label: "Halfway through the Quran", gems: 1, earned: progress.percentage >= 50, special: true },
    { id: "three-quarters", label: "75% of the Quran completed", gems: 1, earned: progress.percentage >= 75, special: true },
    { id: "completion", label: "Quran completion", gems: 1, earned: progress.percentage >= 100, special: true },
  ];
  return {
    milestones,
    gems: milestones.reduce((total, milestone) => total + (milestone.earned ? milestone.gems : 0), 0),
  };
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
    && typeof entry.notes === "string",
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

  return validReadingEntries && validBookmarks && validChecks;
}
