import {
  getJuzSchedule,
  getMushafPage,
  getMushafPageRange,
  getSurah,
  localDateString,
  PORTION_NAMES,
  SURAHS,
  TOTAL_MUSHAF_PAGES,
  type ReadingPlanSelection,
} from "./wirdy-data";

export const MAX_READING_PLAN_DAYS = 10_000;

export type ScheduleId =
  | "29-day-surah"
  | "monthly-juz"
  | "7-day-quran"
  | "custom";

export type ScheduleType =
  | "surah-grouped"
  | "juz-by-juz"
  | "weekly-surah"
  | "custom";

export type SalahAllocations = [number, number, number, number, number];

export type DailyPortion = {
  day: number;
  title: string;
  description: string;
  exampleWeekday?: string;
  isRestDay: boolean;
  startSurahId: number | null;
  startAyah: number | null;
  endSurahId: number | null;
  endAyah: number | null;
  rangeLabel: string;
  /** First physical Madinah Mushaf page touched by this day's Surah/Ayah portion (1–604). */
  physicalStartPage: number | null;
  /** Last physical Madinah Mushaf page touched by this day's Surah/Ayah portion (1–604). */
  physicalEndPage: number | null;
  /** Inclusive count of physical Mushaf pages touched by this portion (may include a shared boundary page). */
  physicalPagesTouched: number;
  /** First non-overlapping physical Mushaf page allocated to this day's page target (1–604). */
  targetStartPage: number | null;
  /** Last non-overlapping physical Mushaf page allocated to this day's page target (1–604). */
  targetEndPage: number | null;
  /** 1-based cumulative start page across the entire plan (1 .. 604 * completions). */
  cumulativeStartPage: number | null;
  /** 1-based cumulative end page across the entire plan (1 .. 604 * completions). */
  cumulativeEndPage: number | null;
  /** 1-based Khatm number where this day's reading begins (null on rest days). */
  khatmNumber: number | null;
  /** True when a single day's target finishes one 604-page Khatm and continues into the next. */
  crossesKhatmBoundary: boolean;
  /** This portion is page-based because the plan was recalculated from a saved position. */
  isRemainingPlan?: boolean;
  /** Authoritative non-overlapping whole-page target for this day. */
  dailyPageTarget: number;
  /** Suggested whole-page allocation across Fajr, Dhuhr, Asr, Maghrib, and Isha. */
  salahAllocations: SalahAllocations;
  /** Optional note explaining a shared mid-page boundary with an adjacent day. */
  sharedBoundaryNote?: string;
};

export type ReadingSchedulePlan = {
  id: ScheduleId;
  name: string;
  description: string;
  type: ScheduleType;
  durationDays: number;
  startDate: string | null;
  completions: number;
  totalTargetPages: number;
  restDayCount: number;
  portions: DailyPortion[];
  /** Remaining-page-plan metadata; absent from legacy full-Quran schedule definitions. */
  remainingPages?: number;
  startPage?: number;
  completedPagesBeforePlan?: number;
};

export type ScheduleOptionMetadata = {
  id: ScheduleId;
  name: string;
  description: string;
  type: ScheduleType;
  defaultDurationDays: number | null;
};

export type CustomScheduleConfig = {
  durationDays: number;
  completions: number;
  startDate?: string | null;
};

export type RemainingPagePlanCalculation = {
  targetPages: number;
  completedPages: number;
  remainingPages: number;
  startPage: number;
};

/** Calculate the unread portion of a chosen completion target without restarting history. */
export function calculateRemainingPagePlan(
  targetPages: number,
  cumulativePagesCompleted: number,
  currentPhysicalPage: number,
): RemainingPagePlanCalculation {
  if (!Number.isSafeInteger(targetPages) || targetPages < 1) {
    throw new Error(`Target pages must be a positive safe integer; received ${targetPages}.`);
  }
  if (!Number.isSafeInteger(cumulativePagesCompleted) || cumulativePagesCompleted < 0) {
    throw new Error(`Completed pages must be a non-negative safe integer; received ${cumulativePagesCompleted}.`);
  }
  if (!Number.isInteger(currentPhysicalPage) || currentPhysicalPage < 0 || currentPhysicalPage > TOTAL_MUSHAF_PAGES) {
    throw new Error(`Current physical page must be between 0 and ${TOTAL_MUSHAF_PAGES}.`);
  }

  const completedPages = Math.max(cumulativePagesCompleted, currentPhysicalPage);
  const positionPage = currentPhysicalPage > 0
    ? currentPhysicalPage
    : cumulativePagesCompleted > 0
      ? ((cumulativePagesCompleted - 1) % TOTAL_MUSHAF_PAGES) + 1
      : 0;
  const startPage = positionPage === 0 || positionPage === TOTAL_MUSHAF_PAGES
    ? 1
    : positionPage + 1;

  return {
    targetPages,
    completedPages,
    remainingPages: Math.max(0, targetPages - completedPages),
    startPage,
  };
}

export type ScheduleValidationSummary = {
  scheduleId: ScheduleId;
  durationDays: number;
  completions: number;
  expectedTotalPages: number;
  actualTargetPageSum: number;
  actualPhysicalPagesTouchedSum: number;
  readingDays: number;
  restDays: number;
  sharedBoundaryCount: number;
  minDailyTarget: number;
  maxDailyTarget: number;
};

export type ScheduleValidationResult = {
  valid: boolean;
  errors: string[];
  warnings: string[];
  summary: ScheduleValidationSummary;
};

/**
 * Display order matches Part 1 of the MyWirdy Reading Schedule specification.
 */
export const SCHEDULE_OPTIONS: readonly ScheduleOptionMetadata[] = [
  {
    id: "29-day-surah",
    name: "29-Day Surah Schedule",
    description:
      "The traditional method of the Sahabah as explained by Ibn Taymiyyah. Grouped by Surahs.",
    type: "surah-grouped",
    defaultDurationDays: 29,
  },
  {
    id: "monthly-juz",
    name: "Monthly Juz-by-Juz",
    description:
      "Complete one Juz every day. A steady and consistent 30-day rhythm for a full completion.",
    type: "juz-by-juz",
    defaultDurationDays: 30,
  },
  {
    id: "7-day-quran",
    name: "7-Day Quran Schedule",
    description:
      "Follow a seven-day Quran reading division attributed to the Sahabah. Complete the Quran over one week through seven organised daily portions.",
    type: "weekly-surah",
    defaultDurationDays: 7,
  },
  {
    id: "custom",
    name: "Create Your Own Plan",
    description:
      "Choose your own Quran completion duration and number of completions. MyWirdy calculates your daily reading target and distributes it across the five Salah prayers.",
    type: "custom",
    defaultDurationDays: null,
  },
] as const;

type Surah29Entry = {
  day: number;
  title: string;
  description: string;
  startPage: number;
  endPage: number;
};

/**
 * Supplied 29-Day Surah Schedule (Ibn Taymiyyah, Majmu' al-Fatawa, Vol. 13, p. 415).
 * All 29 inclusive page ranges and original Surah groupings are preserved verbatim.
 */
export const SURAH_29_DAY_RAW: readonly Surah29Entry[] = [
  { day: 1, title: "Al-Fatihah & First Half of Al-Baqarah", description: "Al-Fatihah (Surah 1) and first half of Al-Baqarah (Surah 2).", startPage: 1, endPage: 24 },
  { day: 2, title: "Second Half of Al-Baqarah", description: "Second half of Al-Baqarah (Surah 2).", startPage: 25, endPage: 49 },
  { day: 3, title: "Ali Imran", description: "Ali Imran (Surah 3).", startPage: 50, endPage: 76 },
  { day: 4, title: "An-Nisa", description: "An-Nisa (Surah 4).", startPage: 77, endPage: 105 },
  { day: 5, title: "Al-Ma'idah", description: "Al-Ma'idah (Surah 5).", startPage: 106, endPage: 127 },
  { day: 6, title: "Al-An'am", description: "Al-An'am (Surah 6).", startPage: 128, endPage: 150 },
  { day: 7, title: "Al-A'raf", description: "Al-A'raf (Surah 7).", startPage: 151, endPage: 176 },
  { day: 8, title: "Al-Anfal", description: "Al-Anfal (Surah 8).", startPage: 177, endPage: 186 },
  { day: 9, title: "At-Tawbah", description: "At-Tawbah (Surah 9).", startPage: 187, endPage: 207 },
  { day: 10, title: "Yunus", description: "Yunus (Surah 10).", startPage: 208, endPage: 220 },
  { day: 11, title: "Hud", description: "Hud (Surah 11).", startPage: 221, endPage: 234 },
  { day: 12, title: "Yusuf & Ar-Ra'd", description: "Yusuf (Surah 12) and Ar-Ra'd (Surah 13).", startPage: 235, endPage: 254 },
  { day: 13, title: "Ibrahim & Al-Hijr", description: "Ibrahim (Surah 14) and Al-Hijr (Surah 15).", startPage: 255, endPage: 266 },
  { day: 14, title: "An-Nahl & Al-Isra", description: "An-Nahl (Surah 16) and Al-Isra (Surah 17).", startPage: 267, endPage: 292 },
  { day: 15, title: "Al-Kahf & Maryam", description: "Al-Kahf (Surah 18) and Maryam (Surah 19).", startPage: 293, endPage: 311 },
  { day: 16, title: "Ta-Ha & Al-Anbiya", description: "Ta-Ha (Surah 20) and Al-Anbiya (Surah 21).", startPage: 312, endPage: 331 },
  { day: 17, title: "Al-Hajj & Al-Mu'minun", description: "Al-Hajj (Surah 22) and Al-Mu'minun (Surah 23).", startPage: 332, endPage: 349 },
  { day: 18, title: "An-Nur & Al-Furqan", description: "An-Nur (Surah 24) and Al-Furqan (Surah 25).", startPage: 350, endPage: 366 },
  { day: 19, title: "Ash-Shu'ara, An-Naml & Al-Qasas", description: "Ash-Shu'ara (Surah 26), An-Naml (Surah 27) and Al-Qasas (Surah 28).", startPage: 367, endPage: 395 },
  { day: 20, title: "Al-Ankabut – As-Sajdah", description: "Al-Ankabut (Surah 29), Ar-Rum (Surah 30), Luqman (Surah 31) and As-Sajdah (Surah 32).", startPage: 396, endPage: 417 },
  { day: 21, title: "Al-Ahzab, Saba & Fatir", description: "Al-Ahzab (Surah 33), Saba (Surah 34) and Fatir (Surah 35).", startPage: 418, endPage: 439 },
  { day: 22, title: "Ya-Sin, As-Saffat & Sad", description: "Ya-Sin (Surah 36), As-Saffat (Surah 37) and Sad (Surah 38).", startPage: 440, endPage: 457 },
  { day: 23, title: "Az-Zumar, Ghafir & Fussilat", description: "Az-Zumar (Surah 39), Ghafir (Surah 40) and Fussilat (Surah 41).", startPage: 458, endPage: 482 },
  { day: 24, title: "Ash-Shura – Al-Ahqaf", description: "Ash-Shura (Surah 42), Az-Zukhruf (Surah 43), Ad-Dukhan (Surah 44), Al-Jathiyah (Surah 45) and Al-Ahqaf (Surah 46).", startPage: 483, endPage: 506 },
  { day: 25, title: "Muhammad – Adh-Dhariyat", description: "Muhammad (Surah 47), Al-Fath (Surah 48), Al-Hujurat (Surah 49), Qaf (Surah 50) and Adh-Dhariyat (Surah 51).", startPage: 507, endPage: 522 },
  { day: 26, title: "At-Tur – Al-Hadid", description: "At-Tur (Surah 52) through Al-Hadid (Surah 57).", startPage: 523, endPage: 541 },
  { day: 27, title: "Al-Mujadilah – At-Tahrim", description: "Al-Mujadilah (Surah 58) through At-Tahrim (Surah 66).", startPage: 542, endPage: 561 },
  { day: 28, title: "Al-Mulk – Al-Mursalat", description: "Al-Mulk (Surah 67) through Al-Mursalat (Surah 77).", startPage: 562, endPage: 581 },
  { day: 29, title: "An-Naba – An-Nas", description: "An-Naba (Surah 78) through An-Nas (Surah 114).", startPage: 582, endPage: 604 },
] as const;

type SevenDayEntry = {
  day: number;
  startSurahId: number;
  endSurahId: number;
  exampleWeekday: string;
  suppliedPages: number;
};

/**
 * Supplied 7-Day Quran Schedule (Hizb/Manzil weekly division attributed to the Sahabah).
 * Example weekdays are informational only; users may begin on any start date.
 */
export const SEVEN_DAY_RAW: readonly SevenDayEntry[] = [
  { day: 1, startSurahId: 1, endSurahId: 4, exampleWeekday: "Friday", suppliedPages: 106 },
  { day: 2, startSurahId: 5, endSurahId: 9, exampleWeekday: "Saturday", suppliedPages: 101 },
  { day: 3, startSurahId: 10, endSurahId: 16, exampleWeekday: "Sunday", suppliedPages: 74 },
  { day: 4, startSurahId: 17, endSurahId: 25, exampleWeekday: "Monday", suppliedPages: 85 },
  { day: 5, startSurahId: 26, endSurahId: 36, exampleWeekday: "Tuesday", suppliedPages: 79 },
  { day: 6, startSurahId: 37, endSurahId: 49, exampleWeekday: "Wednesday", suppliedPages: 72 },
  { day: 7, startSurahId: 50, endSurahId: 114, exampleWeekday: "Thursday", suppliedPages: 87 },
] as const;

function formatAyahRangeLabel(
  startSurahId: number,
  startAyah: number,
  endSurahId: number,
  endAyah: number,
): string {
  const startSurah = getSurah(startSurahId);
  const endSurah = getSurah(endSurahId);
  if (startSurahId === endSurahId) {
    return `${startSurah.name} ${startAyah}–${endAyah}`;
  }
  return `${startSurah.name} ${startAyah} – ${endSurah.name} ${endAyah}`;
}

/**
 * Map a 1-based cumulative plan page (1 .. 604 * completions) onto physical Mushaf page 1–604.
 */
export function cumulativeToMushafPage(cumulativePage: number): number {
  const safe = Math.max(1, Math.floor(cumulativePage));
  return ((safe - 1) % TOTAL_MUSHAF_PAGES) + 1;
}

/**
 * Return the 1-based Khatm number for a 1-based cumulative plan page.
 */
export function cumulativeToKhatmNumber(cumulativePage: number): number {
  const safe = Math.max(1, Math.floor(cumulativePage));
  return Math.floor((safe - 1) / TOTAL_MUSHAF_PAGES) + 1;
}

/**
 * Distribute a whole-page daily target as evenly as possible across the five Salah prayers
 * (Fajr, Dhuhr, Asr, Maghrib, Isha). The returned five numbers always sum to dailyTarget.
 */
export function distributeDailyPagesAcrossSalah(dailyTarget: number): SalahAllocations {
  if (!Number.isInteger(dailyTarget) || dailyTarget < 0) {
    throw new Error(`Daily page target must be a non-negative integer; received ${dailyTarget}.`);
  }
  const base = Math.floor(dailyTarget / PORTION_NAMES.length);
  const remainder = dailyTarget % PORTION_NAMES.length;
  return [
    base + (0 < remainder ? 1 : 0),
    base + (1 < remainder ? 1 : 0),
    base + (2 < remainder ? 1 : 0),
    base + (3 < remainder ? 1 : 0),
    base + (4 < remainder ? 1 : 0),
  ];
}

/**
 * Build the Monthly Juz-by-Juz (30-day) schedule.
 * Preserves all 30 exact Surah/Ayah boundaries from juzs.json while reporting physical pages
 * touched separately from the non-overlapping 604-page daily targets (each of the 4 shared
 * physical boundary pages 62, 121, 201, and 502 is allocated once to the earlier Juz).
 */
export function buildMonthlyJuzSchedule(startDate: string | null = null): ReadingSchedulePlan {
  const juzs = getJuzSchedule();
  let prevTargetEndPage = 0;

  const portions: DailyPortion[] = juzs.map((juz) => {
    const physicalStartPage = getMushafPage(juz.startSurahId, juz.startAyah);
    const physicalEndPage = getMushafPage(juz.endSurahId, juz.endAyah);
    const physicalPagesTouched = physicalEndPage - physicalStartPage + 1;

    const sharesStartPage = physicalStartPage <= prevTargetEndPage;
    const targetStartPage = sharesStartPage ? prevTargetEndPage + 1 : physicalStartPage;
    const targetEndPage = physicalEndPage;
    const dailyPageTarget = targetEndPage - targetStartPage + 1;

    const sharedBoundaryNote = sharesStartPage
      ? `Starts mid-page on page ${physicalStartPage} (shared with Juz ${juz.number - 1}); page ${physicalStartPage} is counted in Juz ${juz.number - 1}'s target.`
      : undefined;

    prevTargetEndPage = targetEndPage;

    return {
      day: juz.number,
      title: `Juz ${juz.number} · ${juz.title}`,
      description: `${juz.rangeLabel} (${juz.verseCount} Ayahs)`,
      isRestDay: false,
      startSurahId: juz.startSurahId,
      startAyah: juz.startAyah,
      endSurahId: juz.endSurahId,
      endAyah: juz.endAyah,
      rangeLabel: juz.rangeLabel,
      physicalStartPage,
      physicalEndPage,
      physicalPagesTouched,
      targetStartPage,
      targetEndPage,
      cumulativeStartPage: targetStartPage,
      cumulativeEndPage: targetEndPage,
      khatmNumber: 1,
      crossesKhatmBoundary: false,
      dailyPageTarget,
      salahAllocations: distributeDailyPagesAcrossSalah(dailyPageTarget),
      sharedBoundaryNote,
    };
  });

  return {
    id: "monthly-juz",
    name: "Monthly Juz-by-Juz",
    description:
      "Complete one Juz every day. A steady and consistent 30-day rhythm for a full completion.",
    type: "juz-by-juz",
    durationDays: portions.length,
    startDate,
    completions: 1,
    totalTargetPages: TOTAL_MUSHAF_PAGES,
    restDayCount: 0,
    portions,
  };
}

/**
 * Build the 29-Day Surah Schedule (Ibn Taymiyyah).
 * Preserves all 29 supplied inclusive page ranges and original Surah groupings verbatim,
 * deriving exact Surah/Ayah start and end boundaries from the local QCF V2 Madinah Mushaf data.
 */
export function build29DaySurahSchedule(startDate: string | null = null): ReadingSchedulePlan {
  const portions: DailyPortion[] = SURAH_29_DAY_RAW.map((entry) => {
    const startRange = getMushafPageRange(entry.startPage);
    const endRange = getMushafPageRange(entry.endPage);
    const dailyPageTarget = entry.endPage - entry.startPage + 1;

    return {
      day: entry.day,
      title: entry.title,
      description: entry.description,
      isRestDay: false,
      startSurahId: startRange.startSurahId,
      startAyah: startRange.startAyah,
      endSurahId: endRange.endSurahId,
      endAyah: endRange.endAyah,
      rangeLabel: formatAyahRangeLabel(
        startRange.startSurahId,
        startRange.startAyah,
        endRange.endSurahId,
        endRange.endAyah,
      ),
      physicalStartPage: entry.startPage,
      physicalEndPage: entry.endPage,
      physicalPagesTouched: dailyPageTarget,
      targetStartPage: entry.startPage,
      targetEndPage: entry.endPage,
      cumulativeStartPage: entry.startPage,
      cumulativeEndPage: entry.endPage,
      khatmNumber: 1,
      crossesKhatmBoundary: false,
      dailyPageTarget,
      salahAllocations: distributeDailyPagesAcrossSalah(dailyPageTarget),
    };
  });

  return {
    id: "29-day-surah",
    name: "29-Day Surah Schedule",
    description:
      "The traditional method of the Sahabah as explained by Ibn Taymiyyah. Grouped by Surahs.",
    type: "surah-grouped",
    durationDays: portions.length,
    startDate,
    completions: 1,
    totalTargetPages: TOTAL_MUSHAF_PAGES,
    restDayCount: 0,
    portions,
  };
}

/**
 * Build the 7-Day Quran Schedule (weekly Sahabah division).
 * Preserves all 7 exact Surah groups. Allocates shared page 106 to Day 1 (106 pages)
 * and pages 107–207 to Day 2 (101 pages), totaling exactly 604 pages.
 */
export function build7DayQuranSchedule(startDate: string | null = null): ReadingSchedulePlan {
  let prevTargetEndPage = 0;

  const portions: DailyPortion[] = SEVEN_DAY_RAW.map((entry) => {
    const startSurah = getSurah(entry.startSurahId);
    const endSurah = getSurah(entry.endSurahId);
    const physicalStartPage = startSurah.pageStart;
    const physicalEndPage = endSurah.pageEnd;
    const physicalPagesTouched = physicalEndPage - physicalStartPage + 1;

    const sharesStartPage = physicalStartPage <= prevTargetEndPage;
    const targetStartPage = sharesStartPage ? prevTargetEndPage + 1 : physicalStartPage;
    const targetEndPage = physicalEndPage;
    const dailyPageTarget = targetEndPage - targetStartPage + 1;

    const sharedBoundaryNote = sharesStartPage
      ? `${startSurah.name} begins on page ${physicalStartPage} (shared with Day ${entry.day - 1}); page ${physicalStartPage} is allocated to Day ${entry.day - 1}, so Day ${entry.day}'s target covers pages ${targetStartPage}–${targetEndPage}.`
      : undefined;

    prevTargetEndPage = targetEndPage;

    return {
      day: entry.day,
      title: `${startSurah.name} – ${endSurah.name}`,
      description: `Surah ${startSurah.id} (${startSurah.name}) through Surah ${endSurah.id} (${endSurah.name}). Traditional example day: ${entry.exampleWeekday}.`,
      exampleWeekday: entry.exampleWeekday,
      isRestDay: false,
      startSurahId: startSurah.id,
      startAyah: 1,
      endSurahId: endSurah.id,
      endAyah: endSurah.verses,
      rangeLabel: formatAyahRangeLabel(startSurah.id, 1, endSurah.id, endSurah.verses),
      physicalStartPage,
      physicalEndPage,
      physicalPagesTouched,
      targetStartPage,
      targetEndPage,
      cumulativeStartPage: targetStartPage,
      cumulativeEndPage: targetEndPage,
      khatmNumber: 1,
      crossesKhatmBoundary: false,
      dailyPageTarget,
      salahAllocations: distributeDailyPagesAcrossSalah(dailyPageTarget),
      sharedBoundaryNote,
    };
  });

  return {
    id: "7-day-quran",
    name: "7-Day Quran Schedule",
    description:
      "Follow a seven-day Quran reading division attributed to the Sahabah. Complete the Quran over one week through seven organised daily portions.",
    type: "weekly-surah",
    durationDays: portions.length,
    startDate,
    completions: 1,
    totalTargetPages: TOTAL_MUSHAF_PAGES,
    restDayCount: 0,
    portions,
  };
}

/**
 * Build a Custom Reading Plan for any duration (>= 1 day) and completion count (>= 1 Khatm).
 * - Total pages = 604 * completions.
 * - Distributes whole pages evenly across the duration using cumulative floor allocation,
 *   guaranteeing exact total coverage and smooth spacing of remainder pages or 0-page rest days
 *   when durationDays exceeds totalTargetPages.
 * - Tracks cumulative pages (1 .. 604 * completions) while cycling physical Mushaf pages 1–604.
 */
export function buildCustomSchedule(config: CustomScheduleConfig): ReadingSchedulePlan {
  const { durationDays, completions, startDate = null } = config;
  if (!Number.isSafeInteger(durationDays) || durationDays < 1) {
    throw new Error(`Custom plan durationDays must be a positive integer; received ${durationDays}.`);
  }
  if (!Number.isSafeInteger(completions) || completions < 1) {
    throw new Error(`Custom plan completions must be a positive integer; received ${completions}.`);
  }

  const totalTargetPages = TOTAL_MUSHAF_PAGES * completions;
  if (!Number.isSafeInteger(totalTargetPages) || !Number.isSafeInteger(totalTargetPages * durationDays)) {
    throw new Error("Custom plan page calculations exceed JavaScript's safe integer range.");
  }
  const portions: DailyPortion[] = [];
  let restDayCount = 0;

  for (let day = 1; day <= durationDays; day += 1) {
    const prevCumulative = Math.floor(((day - 1) * totalTargetPages) / durationDays);
    const nextCumulative = Math.floor((day * totalTargetPages) / durationDays);
    const dailyPageTarget = nextCumulative - prevCumulative;

    if (dailyPageTarget === 0) {
      restDayCount += 1;
      portions.push({
        day,
        title: `Day ${day} · Rest Day`,
        description: "No pages scheduled today. Review earlier reading or rest.",
        isRestDay: true,
        startSurahId: null,
        startAyah: null,
        endSurahId: null,
        endAyah: null,
        rangeLabel: "Rest day (0 pages)",
        physicalStartPage: null,
        physicalEndPage: null,
        physicalPagesTouched: 0,
        targetStartPage: null,
        targetEndPage: null,
        cumulativeStartPage: null,
        cumulativeEndPage: null,
        khatmNumber: null,
        crossesKhatmBoundary: false,
        dailyPageTarget: 0,
        salahAllocations: [0, 0, 0, 0, 0],
      });
      continue;
    }

    const cumulativeStartPage = prevCumulative + 1;
    const cumulativeEndPage = nextCumulative;
    const targetStartPage = cumulativeToMushafPage(cumulativeStartPage);
    const targetEndPage = cumulativeToMushafPage(cumulativeEndPage);
    const startKhatm = cumulativeToKhatmNumber(cumulativeStartPage);
    const endKhatm = cumulativeToKhatmNumber(cumulativeEndPage);
    const crossesKhatmBoundary = endKhatm > startKhatm;

    const startRange = getMushafPageRange(targetStartPage);
    const endRange = getMushafPageRange(targetEndPage);
    const rangeLabel = formatAyahRangeLabel(
      startRange.startSurahId,
      startRange.startAyah,
      endRange.endSurahId,
      endRange.endAyah,
    );

    const khatmPrefix =
      completions > 1
        ? crossesKhatmBoundary
          ? `Khatm ${startKhatm}–${endKhatm} · `
          : `Khatm ${startKhatm} · `
        : "";

    const pageSpanText =
      dailyPageTarget === 1
        ? `Page ${targetStartPage}`
        : `Pages ${targetStartPage}–${targetEndPage}`;

    portions.push({
      day,
      title: `${khatmPrefix}${pageSpanText}`,
      description: `${dailyPageTarget} ${dailyPageTarget === 1 ? "page" : "pages"} · ${rangeLabel}`,
      isRestDay: false,
      startSurahId: startRange.startSurahId,
      startAyah: startRange.startAyah,
      endSurahId: endRange.endSurahId,
      endAyah: endRange.endAyah,
      rangeLabel,
      physicalStartPage: targetStartPage,
      physicalEndPage: targetEndPage,
      physicalPagesTouched: dailyPageTarget,
      targetStartPage,
      targetEndPage,
      cumulativeStartPage,
      cumulativeEndPage,
      khatmNumber: startKhatm,
      crossesKhatmBoundary,
      dailyPageTarget,
      salahAllocations: distributeDailyPagesAcrossSalah(dailyPageTarget),
    });
  }

  return {
    id: "custom",
    name: "Create Your Own Plan",
    description: `${completions} ${completions === 1 ? "Khatm" : "Khatms"} (${totalTargetPages.toLocaleString()} pages) over ${durationDays} ${durationDays === 1 ? "day" : "days"}.`,
    type: "custom",
    durationDays,
    startDate,
    completions,
    totalTargetPages,
    restDayCount,
    portions,
  };
}

function remainingPageAtOffset(startPage: number, offset: number): number {
  return ((startPage - 1 + offset) % TOTAL_MUSHAF_PAGES) + 1;
}

function buildRemainingPagePortion(
  selection: ReadingPlanSelection,
  day: number,
): DailyPortion | null {
  if (
    !Number.isInteger(day)
    || day < 1
    || day > selection.durationDays
    || selection.remainingPages === undefined
    || selection.startPage === undefined
    || selection.completedPagesBeforePlan === undefined
  ) return null;

  const previousCumulative = Math.floor(((day - 1) * selection.remainingPages) / selection.durationDays);
  const nextCumulative = Math.floor((day * selection.remainingPages) / selection.durationDays);
  const dailyPageTarget = nextCumulative - previousCumulative;
  if (dailyPageTarget === 0) {
    return {
      day,
      title: `Day ${day} · Rest Day`,
      description: "No remaining pages are assigned today.",
      isRestDay: true,
      startSurahId: null,
      startAyah: null,
      endSurahId: null,
      endAyah: null,
      rangeLabel: "Rest day (0 pages)",
      physicalStartPage: null,
      physicalEndPage: null,
      physicalPagesTouched: 0,
      targetStartPage: null,
      targetEndPage: null,
      cumulativeStartPage: null,
      cumulativeEndPage: null,
      khatmNumber: null,
      crossesKhatmBoundary: false,
      isRemainingPlan: true,
      dailyPageTarget: 0,
      salahAllocations: [0, 0, 0, 0, 0],
    };
  }

  const targetStartPage = remainingPageAtOffset(selection.startPage, previousCumulative);
  const targetEndPage = remainingPageAtOffset(selection.startPage, nextCumulative - 1);
  const startRange = getMushafPageRange(targetStartPage);
  const endRange = getMushafPageRange(targetEndPage);
  const cumulativeStartPage = selection.completedPagesBeforePlan + previousCumulative + 1;
  const cumulativeEndPage = selection.completedPagesBeforePlan + nextCumulative;
  const khatmNumber = Math.floor((cumulativeStartPage - 1) / TOTAL_MUSHAF_PAGES) + 1;
  const endKhatmNumber = Math.floor((cumulativeEndPage - 1) / TOTAL_MUSHAF_PAGES) + 1;
  const physicalStartCycle = Math.floor((selection.startPage - 1 + previousCumulative) / TOTAL_MUSHAF_PAGES);
  const physicalEndCycle = Math.floor((selection.startPage - 1 + nextCumulative - 1) / TOTAL_MUSHAF_PAGES);
  const crossesKhatmBoundary = physicalEndCycle > physicalStartCycle || endKhatmNumber > khatmNumber;
  const rangeLabel = formatAyahRangeLabel(
    startRange.startSurahId,
    startRange.startAyah,
    endRange.endSurahId,
    endRange.endAyah,
  );

  return {
    day,
    title: `Day ${day} · ${dailyPageTarget.toLocaleString()} page-based target`,
    description: `${dailyPageTarget.toLocaleString()} suggested pages · ${rangeLabel}`,
    isRestDay: false,
    startSurahId: startRange.startSurahId,
    startAyah: startRange.startAyah,
    endSurahId: endRange.endSurahId,
    endAyah: endRange.endAyah,
    rangeLabel,
    physicalStartPage: targetStartPage,
    physicalEndPage: targetEndPage,
    physicalPagesTouched: Math.min(dailyPageTarget, TOTAL_MUSHAF_PAGES),
    targetStartPage,
    targetEndPage,
    cumulativeStartPage,
    cumulativeEndPage,
    khatmNumber,
    crossesKhatmBoundary,
    isRemainingPlan: true,
    dailyPageTarget,
    salahAllocations: distributeDailyPagesAcrossSalah(dailyPageTarget),
  };
}

/** Build a page-based plan for only the unread pages after a saved shared position. */
export function buildRemainingPageSchedule(
  selection: ReadingPlanSelection,
): ReadingSchedulePlan {
  const {
    remainingPages,
    startPage,
    completedPagesBeforePlan,
  } = selection;
  if (
    !Number.isSafeInteger(selection.durationDays)
    || selection.durationDays < 1
    || selection.durationDays > MAX_READING_PLAN_DAYS
  ) {
    throw new Error(`Remaining-plan durationDays must be between 1 and ${MAX_READING_PLAN_DAYS}; received ${selection.durationDays}.`);
  }
  if (typeof remainingPages !== "number" || !Number.isSafeInteger(remainingPages) || remainingPages < 1) {
    throw new Error(`Remaining-plan pages must be a positive safe integer; received ${remainingPages}.`);
  }
  if (
    typeof startPage !== "number"
    || !Number.isInteger(startPage)
    || startPage < 1
    || startPage > TOTAL_MUSHAF_PAGES
  ) {
    throw new Error(`Remaining-plan startPage must be between 1 and ${TOTAL_MUSHAF_PAGES}.`);
  }
  if (
    typeof completedPagesBeforePlan !== "number"
    || !Number.isSafeInteger(completedPagesBeforePlan)
    || completedPagesBeforePlan < 0
  ) {
    throw new Error(`completedPagesBeforePlan must be a non-negative safe integer; received ${completedPagesBeforePlan}.`);
  }
  if (!Number.isSafeInteger(remainingPages * selection.durationDays)) {
    throw new Error("Remaining-plan page calculations exceed JavaScript's safe integer range.");
  }

  const portions = Array.from({ length: selection.durationDays }, (_, index) =>
    buildRemainingPagePortion(selection, index + 1),
  ).filter((portion): portion is DailyPortion => portion !== null);
  const option = SCHEDULE_OPTIONS.find((item) => item.id === selection.scheduleId);
  const restDayCount = portions.filter((portion) => portion.isRestDay).length;

  return {
    id: selection.scheduleId,
    name: option?.name ?? "Reading schedule",
    description: `Page-based remaining plan: ${remainingPages.toLocaleString()} pages over ${selection.durationDays} ${selection.durationDays === 1 ? "day" : "days"}.`,
    type: selection.scheduleType,
    durationDays: selection.durationDays,
    startDate: selection.startDate,
    completions: selection.completions,
    totalTargetPages: remainingPages,
    restDayCount,
    portions,
    remainingPages,
    startPage,
    completedPagesBeforePlan,
  };
}

/** Build the schedule selected in onboarding from its persisted configuration. */
export function buildReadingSchedulePlan(
  selection: ReadingPlanSelection,
): ReadingSchedulePlan {
  if (selection.remainingPages !== undefined) {
    return buildRemainingPageSchedule(selection);
  }
  switch (selection.scheduleId) {
    case "29-day-surah":
      return build29DaySurahSchedule(selection.startDate);
    case "monthly-juz":
      return buildMonthlyJuzSchedule(selection.startDate);
    case "7-day-quran":
      return build7DayQuranSchedule(selection.startDate);
    case "custom":
      return buildCustomSchedule({
        durationDays: selection.durationDays,
        completions: selection.completions,
        startDate: selection.startDate,
      });
  }
}

/**
 * Build just one day's portion from a selected plan without allocating every day.
 * This keeps the dashboard responsive for long custom schedules while preserving the
 * exact same formulas as buildCustomSchedule.
 */
export function getReadingPlanPortion(
  selection: ReadingPlanSelection,
  day: number,
): DailyPortion | null {
  if (!Number.isInteger(day) || day < 1 || day > selection.durationDays) return null;
  if (selection.remainingPages !== undefined) {
    return buildRemainingPagePortion(selection, day);
  }

  if (selection.scheduleId === "29-day-surah") {
    return build29DaySurahSchedule(selection.startDate).portions[day - 1] ?? null;
  }
  if (selection.scheduleId === "monthly-juz") {
    return buildMonthlyJuzSchedule(selection.startDate).portions[day - 1] ?? null;
  }
  if (selection.scheduleId === "7-day-quran") {
    return build7DayQuranSchedule(selection.startDate).portions[day - 1] ?? null;
  }

  const totalTargetPages = TOTAL_MUSHAF_PAGES * selection.completions;
  const previousCumulative = Math.floor(((day - 1) * totalTargetPages) / selection.durationDays);
  const nextCumulative = Math.floor((day * totalTargetPages) / selection.durationDays);
  const dailyPageTarget = nextCumulative - previousCumulative;
  if (dailyPageTarget === 0) {
    return {
      day,
      title: `Day ${day} · Rest Day`,
      description: "No pages scheduled today. Review earlier reading or rest.",
      isRestDay: true,
      startSurahId: null,
      startAyah: null,
      endSurahId: null,
      endAyah: null,
      rangeLabel: "Rest day (0 pages)",
      physicalStartPage: null,
      physicalEndPage: null,
      physicalPagesTouched: 0,
      targetStartPage: null,
      targetEndPage: null,
      cumulativeStartPage: null,
      cumulativeEndPage: null,
      khatmNumber: null,
      crossesKhatmBoundary: false,
      dailyPageTarget: 0,
      salahAllocations: [0, 0, 0, 0, 0],
    };
  }

  const cumulativeStartPage = previousCumulative + 1;
  const cumulativeEndPage = nextCumulative;
  const targetStartPage = cumulativeToMushafPage(cumulativeStartPage);
  const targetEndPage = cumulativeToMushafPage(cumulativeEndPage);
  const startKhatm = cumulativeToKhatmNumber(cumulativeStartPage);
  const endKhatm = cumulativeToKhatmNumber(cumulativeEndPage);
  const crossesKhatmBoundary = endKhatm > startKhatm;
  const startRange = getMushafPageRange(targetStartPage);
  const endRange = getMushafPageRange(targetEndPage);
  const rangeLabel = formatAyahRangeLabel(
    startRange.startSurahId,
    startRange.startAyah,
    endRange.endSurahId,
    endRange.endAyah,
  );
  const khatmPrefix =
    selection.completions > 1
      ? crossesKhatmBoundary
        ? `Khatm ${startKhatm}–${endKhatm} · `
        : `Khatm ${startKhatm} · `
      : "";
  const pageSpanText =
    dailyPageTarget === 1
      ? `Page ${targetStartPage}`
      : `Pages ${targetStartPage}–${targetEndPage}`;

  return {
    day,
    title: `${khatmPrefix}${pageSpanText}`,
    description: `${dailyPageTarget} ${dailyPageTarget === 1 ? "page" : "pages"} · ${rangeLabel}`,
    isRestDay: false,
    startSurahId: startRange.startSurahId,
    startAyah: startRange.startAyah,
    endSurahId: endRange.endSurahId,
    endAyah: endRange.endAyah,
    rangeLabel,
    physicalStartPage: targetStartPage,
    physicalEndPage: targetEndPage,
    physicalPagesTouched: dailyPageTarget,
    targetStartPage,
    targetEndPage,
    cumulativeStartPage,
    cumulativeEndPage,
    khatmNumber: startKhatm,
    crossesKhatmBoundary,
    dailyPageTarget,
    salahAllocations: distributeDailyPagesAcrossSalah(dailyPageTarget),
  };
}

/**
 * Return the selected plan's 1-based active day, or null before its start and after
 * its duration. ISO local-date strings are converted to UTC day ordinals to avoid
 * daylight-saving changes shifting a reading day.
 */
export function getReadingPlanDayNumber(
  selection: ReadingPlanSelection,
  date = localDateString(),
): number | null {
  const toDayNumber = (value: string): number | null => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const [year, month, day] = value.split("-").map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() !== year
      || parsed.getUTCMonth() !== month - 1
      || parsed.getUTCDate() !== day
    ) return null;
    return Math.floor(parsed.getTime() / 86_400_000);
  };

  const start = toDayNumber(selection.startDate);
  const current = toDayNumber(date);
  if (start === null || current === null) return null;

  const day = current - start + 1;
  return day >= 1 && day <= selection.durationDays ? day : null;
}

/**
 * Validate a built ReadingSchedulePlan before activation:
 * - Verifies duration, completion count, and sequential day numbering.
 * - Verifies every non-rest portion has valid Surah/Ayah and Mushaf page positions.
 * - Verifies all 604 * completions target pages are covered contiguously with zero gaps or overlaps.
 * - Verifies daily targets sum to 604 * completions and every day's 5 Salah allocations equal its daily target.
 * - Verifies rest days have 0 pages and all-zero Salah allocations.
 */
export function validateReadingSchedule(plan: ReadingSchedulePlan): ScheduleValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const isRemainingPlan = plan.remainingPages !== undefined;
  const completedPagesBeforePlan = plan.completedPagesBeforePlan ?? 0;

  if (!Number.isSafeInteger(plan.durationDays) || plan.durationDays < 1) {
    errors.push(`Invalid durationDays: ${plan.durationDays}.`);
  }
  if (!Number.isSafeInteger(plan.completions) || plan.completions < 1) {
    errors.push(`Invalid completions: ${plan.completions}.`);
  }

  const expectedTotalPages = isRemainingPlan
    ? plan.remainingPages ?? 0
    : TOTAL_MUSHAF_PAGES * plan.completions;
  if (isRemainingPlan) {
    if (!Number.isSafeInteger(plan.remainingPages) || (plan.remainingPages ?? 0) < 1) {
      errors.push(`Invalid remainingPages: ${plan.remainingPages}.`);
    }
    if (!Number.isInteger(plan.startPage) || (plan.startPage ?? 0) < 1 || (plan.startPage ?? 605) > TOTAL_MUSHAF_PAGES) {
      errors.push(`Invalid remaining-plan startPage: ${plan.startPage}.`);
    }
    if (!Number.isSafeInteger(completedPagesBeforePlan) || completedPagesBeforePlan < 0) {
      errors.push(`Invalid completedPagesBeforePlan: ${completedPagesBeforePlan}.`);
    }
  }
  if (
    Number.isSafeInteger(plan.durationDays)
    && Number.isSafeInteger(plan.completions)
    && !Number.isSafeInteger(expectedTotalPages * plan.durationDays)
  ) {
    errors.push("Plan page calculations exceed JavaScript's safe integer range.");
  }
  if (plan.totalTargetPages !== expectedTotalPages) {
    errors.push(
      `Plan totalTargetPages (${plan.totalTargetPages}) does not equal 604 × ${plan.completions} (${expectedTotalPages}).`,
    );
  }
  if (plan.portions.length !== plan.durationDays) {
    errors.push(
      `Portion count (${plan.portions.length}) does not match durationDays (${plan.durationDays}).`,
    );
  }

  let actualTargetPageSum = 0;
  let actualPhysicalPagesTouchedSum = 0;
  let readingDays = 0;
  let restDays = 0;
  let sharedBoundaryCount = 0;
  let prevCumulativeEnd = completedPagesBeforePlan;
  let allocatedPageCount = 0;
  let minDailyTarget = Number.POSITIVE_INFINITY;
  let maxDailyTarget = 0;

  for (let idx = 0; idx < plan.portions.length; idx += 1) {
    const p = plan.portions[idx];
    const expectedDay = idx + 1;
    if (p.day !== expectedDay) {
      errors.push(`Portion at index ${idx} has day=${p.day}, expected ${expectedDay}.`);
    }

    if (!Number.isInteger(p.dailyPageTarget) || p.dailyPageTarget < 0) {
      errors.push(`Day ${p.day} has invalid dailyPageTarget (${p.dailyPageTarget}).`);
    }

    if (p.salahAllocations.length !== PORTION_NAMES.length) {
      errors.push(`Day ${p.day} does not have ${PORTION_NAMES.length} Salah allocations.`);
    } else {
      const salahSum = p.salahAllocations.reduce((sum, n) => sum + n, 0);
      if (p.salahAllocations.some((n) => !Number.isInteger(n) || n < 0)) {
        errors.push(`Day ${p.day} has non-integer or negative Salah allocation.`);
      }
      if (salahSum !== p.dailyPageTarget) {
        errors.push(
          `Day ${p.day} Salah allocations sum to ${salahSum}, expected dailyPageTarget ${p.dailyPageTarget}.`,
        );
      }
    }

    actualTargetPageSum += p.dailyPageTarget;
    actualPhysicalPagesTouchedSum += p.physicalPagesTouched;
    if (p.dailyPageTarget < minDailyTarget) minDailyTarget = p.dailyPageTarget;
    if (p.dailyPageTarget > maxDailyTarget) maxDailyTarget = p.dailyPageTarget;

    if (p.sharedBoundaryNote) {
      sharedBoundaryCount += 1;
      warnings.push(`Day ${p.day}: ${p.sharedBoundaryNote}`);
    }

    if (p.isRestDay) {
      restDays += 1;
      if (p.dailyPageTarget !== 0 || p.physicalPagesTouched !== 0) {
        errors.push(`Day ${p.day} is marked as a rest day but has non-zero pages.`);
      }
      if (
        p.startSurahId !== null
        || p.startAyah !== null
        || p.endSurahId !== null
        || p.endAyah !== null
        || p.targetStartPage !== null
        || p.targetEndPage !== null
        || p.cumulativeStartPage !== null
        || p.cumulativeEndPage !== null
      ) {
        errors.push(`Day ${p.day} is marked as a rest day but has non-null page/Ayah fields.`);
      }
      continue;
    }

    readingDays += 1;
    if (p.dailyPageTarget < 1) {
      errors.push(`Day ${p.day} is not a rest day but has dailyPageTarget=${p.dailyPageTarget}.`);
    }

    if (
      p.startSurahId === null
      || p.startAyah === null
      || p.endSurahId === null
      || p.endAyah === null
    ) {
      errors.push(`Day ${p.day} is missing Surah/Ayah boundaries.`);
    } else {
      if (p.startSurahId < 1 || p.startSurahId > SURAHS.length) {
        errors.push(`Day ${p.day} has out-of-range startSurahId (${p.startSurahId}).`);
      } else {
        const s = getSurah(p.startSurahId);
        if (p.startAyah < 1 || p.startAyah > s.verses) {
          errors.push(`Day ${p.day} has out-of-range startAyah (${p.startAyah} for Surah ${s.id}).`);
        }
      }
      if (p.endSurahId < 1 || p.endSurahId > SURAHS.length) {
        errors.push(`Day ${p.day} has out-of-range endSurahId (${p.endSurahId}).`);
      } else {
        const s = getSurah(p.endSurahId);
        if (p.endAyah < 1 || p.endAyah > s.verses) {
          errors.push(`Day ${p.day} has out-of-range endAyah (${p.endAyah} for Surah ${s.id}).`);
        }
      }
    }

    if (
      p.physicalStartPage === null
      || p.physicalEndPage === null
      || p.physicalStartPage < 1
      || p.physicalStartPage > TOTAL_MUSHAF_PAGES
      || p.physicalEndPage < 1
      || p.physicalEndPage > TOTAL_MUSHAF_PAGES
    ) {
      errors.push(`Day ${p.day} has invalid physical page range (${p.physicalStartPage}–${p.physicalEndPage}).`);
    }

    if (
      p.targetStartPage === null
      || p.targetEndPage === null
      || p.targetStartPage < 1
      || p.targetStartPage > TOTAL_MUSHAF_PAGES
      || p.targetEndPage < 1
      || p.targetEndPage > TOTAL_MUSHAF_PAGES
    ) {
      errors.push(`Day ${p.day} has invalid target page range (${p.targetStartPage}–${p.targetEndPage}).`);
    }

    if (p.cumulativeStartPage === null || p.cumulativeEndPage === null) {
      errors.push(`Day ${p.day} is missing cumulative page boundaries.`);
    } else {
      if (p.cumulativeStartPage !== prevCumulativeEnd + 1) {
        errors.push(
          `Day ${p.day} cumulativeStartPage (${p.cumulativeStartPage}) is not contiguous with previous end (${prevCumulativeEnd}).`,
        );
      }
      const cumulativeSpan = p.cumulativeEndPage - p.cumulativeStartPage + 1;
      if (cumulativeSpan !== p.dailyPageTarget) {
        errors.push(
          `Day ${p.day} cumulative page span (${cumulativeSpan}) does not equal dailyPageTarget (${p.dailyPageTarget}).`,
        );
      }
      const expectedPhysicalStart = isRemainingPlan && plan.startPage !== undefined
        ? remainingPageAtOffset(plan.startPage, allocatedPageCount)
        : cumulativeToMushafPage(p.cumulativeStartPage);
      const expectedPhysicalEnd = isRemainingPlan && plan.startPage !== undefined
        ? remainingPageAtOffset(plan.startPage, allocatedPageCount + p.dailyPageTarget - 1)
        : cumulativeToMushafPage(p.cumulativeEndPage);
      if (p.targetStartPage !== expectedPhysicalStart) {
        errors.push(`Day ${p.day} targetStartPage does not match cumulativeStartPage.`);
      }
      if (p.targetEndPage !== expectedPhysicalEnd) {
        errors.push(`Day ${p.day} targetEndPage does not match cumulativeEndPage.`);
      }
      prevCumulativeEnd = p.cumulativeEndPage;
    }
    allocatedPageCount += p.dailyPageTarget;
  }

  if (actualTargetPageSum !== expectedTotalPages) {
    errors.push(
      `Sum of dailyPageTarget (${actualTargetPageSum}) does not equal expectedTotalPages (${expectedTotalPages}).`,
    );
  }
  if (prevCumulativeEnd !== completedPagesBeforePlan + expectedTotalPages) {
    errors.push(
      `Final cumulative page (${prevCumulativeEnd}) does not reach expected cumulative page ${completedPagesBeforePlan + expectedTotalPages}.`,
    );
  }
  if (restDays !== plan.restDayCount) {
    errors.push(`Counted restDays (${restDays}) does not match plan.restDayCount (${plan.restDayCount}).`);
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    summary: {
      scheduleId: plan.id,
      durationDays: plan.durationDays,
      completions: plan.completions,
      expectedTotalPages,
      actualTargetPageSum,
      actualPhysicalPagesTouchedSum,
      readingDays,
      restDays,
      sharedBoundaryCount,
      minDailyTarget: Number.isFinite(minDailyTarget) ? minDailyTarget : 0,
      maxDailyTarget,
    },
  };
}
