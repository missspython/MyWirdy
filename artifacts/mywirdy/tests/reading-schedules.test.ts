import assert from "node:assert/strict";
import {
  build29DaySurahSchedule,
  build7DayQuranSchedule,
  buildCustomSchedule,
  buildMonthlyJuzSchedule,
  buildReadingSchedulePlan,
  calculateRemainingPagePlan,
  cumulativeToKhatmNumber,
  cumulativeToMushafPage,
  distributeDailyPagesAcrossSalah,
  getReadingPlanPortion,
  SEVEN_DAY_RAW,
  SURAH_29_DAY_RAW,
  validateReadingSchedule,
  type CustomScheduleConfig,
  type ReadingSchedulePlan,
} from "../src/lib/reading-schedules.ts";
import { getMushafPageRange, getSurah, TOTAL_MUSHAF_PAGES } from "../src/lib/wirdy-data.ts";

let testsPassed = 0;

function check(name: string, assertion: () => void): void {
  assertion();
  testsPassed += 1;
  console.log(`PASS ${name}`);
}

const EXPECTED_JUZ_BOUNDARIES = [
  [1, 1, 2, 141],
  [2, 142, 2, 252],
  [2, 253, 3, 92],
  [3, 93, 4, 23],
  [4, 24, 4, 147],
  [4, 148, 5, 81],
  [5, 82, 6, 110],
  [6, 111, 7, 87],
  [7, 88, 8, 40],
  [8, 41, 9, 92],
  [9, 93, 11, 5],
  [11, 6, 12, 52],
  [12, 53, 14, 52],
  [15, 1, 16, 128],
  [17, 1, 18, 74],
  [18, 75, 20, 135],
  [21, 1, 22, 78],
  [23, 1, 25, 20],
  [25, 21, 27, 55],
  [27, 56, 29, 45],
  [29, 46, 33, 30],
  [33, 31, 36, 27],
  [36, 28, 39, 31],
  [39, 32, 41, 46],
  [41, 47, 45, 37],
  [46, 1, 51, 30],
  [51, 31, 57, 29],
  [58, 1, 66, 12],
  [67, 1, 77, 50],
  [78, 1, 114, 6],
] as const;

const EXPECTED_29_DAY_RANGES = [
  [1, 24],
  [25, 49],
  [50, 76],
  [77, 105],
  [106, 127],
  [128, 150],
  [151, 176],
  [177, 186],
  [187, 207],
  [208, 220],
  [221, 234],
  [235, 254],
  [255, 266],
  [267, 292],
  [293, 311],
  [312, 331],
  [332, 349],
  [350, 366],
  [367, 395],
  [396, 417],
  [418, 439],
  [440, 457],
  [458, 482],
  [483, 506],
  [507, 522],
  [523, 541],
  [542, 561],
  [562, 581],
  [582, 604],
] as const;

const EXPECTED_29_DAY_DESCRIPTIONS = [
  "Al-Fatihah (Surah 1) and first half of Al-Baqarah (Surah 2).",
  "Second half of Al-Baqarah (Surah 2).",
  "Ali Imran (Surah 3).",
  "An-Nisa (Surah 4).",
  "Al-Ma'idah (Surah 5).",
  "Al-An'am (Surah 6).",
  "Al-A'raf (Surah 7).",
  "Al-Anfal (Surah 8).",
  "At-Tawbah (Surah 9).",
  "Yunus (Surah 10).",
  "Hud (Surah 11).",
  "Yusuf (Surah 12) and Ar-Ra'd (Surah 13).",
  "Ibrahim (Surah 14) and Al-Hijr (Surah 15).",
  "An-Nahl (Surah 16) and Al-Isra (Surah 17).",
  "Al-Kahf (Surah 18) and Maryam (Surah 19).",
  "Ta-Ha (Surah 20) and Al-Anbiya (Surah 21).",
  "Al-Hajj (Surah 22) and Al-Mu'minun (Surah 23).",
  "An-Nur (Surah 24) and Al-Furqan (Surah 25).",
  "Ash-Shu'ara (Surah 26), An-Naml (Surah 27) and Al-Qasas (Surah 28).",
  "Al-Ankabut (Surah 29), Ar-Rum (Surah 30), Luqman (Surah 31) and As-Sajdah (Surah 32).",
  "Al-Ahzab (Surah 33), Saba (Surah 34) and Fatir (Surah 35).",
  "Ya-Sin (Surah 36), As-Saffat (Surah 37) and Sad (Surah 38).",
  "Az-Zumar (Surah 39), Ghafir (Surah 40) and Fussilat (Surah 41).",
  "Ash-Shura (Surah 42), Az-Zukhruf (Surah 43), Ad-Dukhan (Surah 44), Al-Jathiyah (Surah 45) and Al-Ahqaf (Surah 46).",
  "Muhammad (Surah 47), Al-Fath (Surah 48), Al-Hujurat (Surah 49), Qaf (Surah 50) and Adh-Dhariyat (Surah 51).",
  "At-Tur (Surah 52) through Al-Hadid (Surah 57).",
  "Al-Mujadilah (Surah 58) through At-Tahrim (Surah 66).",
  "Al-Mulk (Surah 67) through Al-Mursalat (Surah 77).",
  "An-Naba (Surah 78) through An-Nas (Surah 114).",
] as const;

const EXPECTED_29_DAY_DERIVED_BOUNDARIES = [
  [1, 1, 2, 163],
  [2, 164, 2, 286],
  [3, 1, 3, 200],
  [4, 1, 4, 175],
  [4, 176, 5, 120],
  [6, 1, 6, 165],
  [7, 1, 7, 206],
  [8, 1, 8, 75],
  [9, 1, 9, 129],
  [10, 1, 10, 106],
  [10, 107, 11, 117],
  [11, 118, 13, 42],
  [13, 43, 15, 90],
  [15, 91, 17, 104],
  [17, 105, 19, 95],
  [19, 96, 21, 112],
  [22, 1, 23, 118],
  [24, 1, 25, 77],
  [26, 1, 28, 84],
  [28, 85, 32, 30],
  [33, 1, 35, 44],
  [35, 45, 38, 83],
  [38, 84, 41, 54],
  [42, 1, 46, 35],
  [47, 1, 51, 51],
  [51, 52, 57, 29],
  [58, 1, 66, 12],
  [67, 1, 77, 50],
  [78, 1, 114, 6],
] as const;

const EXPECTED_7_DAY_GROUPS = [
  [1, 4, "Friday", 106],
  [5, 9, "Saturday", 101],
  [10, 16, "Sunday", 74],
  [17, 25, "Monday", 85],
  [26, 36, "Tuesday", 79],
  [37, 49, "Wednesday", 72],
  [50, 114, "Thursday", 87],
] as const;

function expectValid(plan: ReadingSchedulePlan): void {
  const result = validateReadingSchedule(plan);
  assert.equal(result.valid, true, result.errors.join("\n"));
  assert.deepEqual(result.errors, []);
  assert.equal(result.summary.actualTargetPageSum, 604 * plan.completions);
  assert.equal(result.summary.expectedTotalPages, 604 * plan.completions);
}

function expectInvalidInput(callback: () => unknown): void {
  assert.throws(callback, Error);
}

check("monthly plan preserves all 30 exact Juz Surah/Ayah boundaries", () => {
  const plan = buildMonthlyJuzSchedule();
  assert.equal(plan.portions.length, 30);
  assert.deepEqual(
    plan.portions.map((portion) => [
      portion.startSurahId,
      portion.startAyah,
      portion.endSurahId,
      portion.endAyah,
    ]),
    EXPECTED_JUZ_BOUNDARIES,
  );
  expectValid(plan);
});

check("monthly plan separates physical pages touched from one-time target allocations", () => {
  const plan = buildMonthlyJuzSchedule();
  assert.equal(
    plan.portions.reduce((sum, portion) => sum + portion.physicalPagesTouched, 0),
    608,
  );
  assert.equal(
    plan.portions.reduce((sum, portion) => sum + portion.dailyPageTarget, 0),
    604,
  );

  const sharedBoundaries = [
    { day: 4, page: 62, targetStart: 63 },
    { day: 7, page: 121, targetStart: 122 },
    { day: 11, page: 201, targetStart: 202 },
    { day: 26, page: 502, targetStart: 503 },
  ];
  for (const { day, page, targetStart } of sharedBoundaries) {
    const previous = plan.portions[day - 2];
    const current = plan.portions[day - 1];
    assert.equal(previous.physicalEndPage, page);
    assert.equal(previous.targetEndPage, page);
    assert.equal(current.physicalStartPage, page);
    assert.equal(current.targetStartPage, targetStart);
    assert.equal(current.physicalPagesTouched, current.dailyPageTarget + 1);
    assert.match(current.sharedBoundaryNote ?? "", new RegExp(`page ${page}`));
  }

  let expectedNextPage = 1;
  for (const portion of plan.portions) {
    assert.equal(portion.targetStartPage, expectedNextPage);
    assert.equal(
      portion.dailyPageTarget,
      (portion.targetEndPage ?? 0) - (portion.targetStartPage ?? 0) + 1,
    );
    expectedNextPage = (portion.targetEndPage ?? 0) + 1;
  }
  assert.equal(expectedNextPage, 605);
  assert.equal(validateReadingSchedule(plan).summary.sharedBoundaryCount, 4);
});

check("29-Day plan preserves all supplied inclusive page ranges and groupings", () => {
  const plan = build29DaySurahSchedule();
  assert.equal(SURAH_29_DAY_RAW.length, 29);
  assert.equal(plan.portions.length, 29);
  assert.deepEqual(
    SURAH_29_DAY_RAW.map(({ startPage, endPage }) => [startPage, endPage]),
    EXPECTED_29_DAY_RANGES,
  );
  assert.deepEqual(
    SURAH_29_DAY_RAW.map(({ title }) => title),
    plan.portions.map(({ title }) => title),
  );
  assert.deepEqual(
    SURAH_29_DAY_RAW.map(({ description }) => description),
    EXPECTED_29_DAY_DESCRIPTIONS,
  );
  assert.deepEqual(
    plan.portions.map(({ description }) => description),
    EXPECTED_29_DAY_DESCRIPTIONS,
  );
  assert.deepEqual(
    plan.portions.map(({ targetStartPage, targetEndPage, dailyPageTarget }) => [
      targetStartPage,
      targetEndPage,
      dailyPageTarget,
    ]),
    EXPECTED_29_DAY_RANGES.map(([start, end]) => [start, end, end - start + 1]),
  );

  for (let index = 0; index < plan.portions.length; index += 1) {
    const raw = SURAH_29_DAY_RAW[index];
    const portion = plan.portions[index];
    assert.equal(portion.physicalStartPage, raw.startPage);
    assert.equal(portion.physicalEndPage, raw.endPage);

    const expectedStart = getMushafPageRange(raw.startPage);
    const expectedEnd = getMushafPageRange(raw.endPage);
    assert.deepEqual(
      [
        portion.startSurahId,
        portion.startAyah,
        portion.endSurahId,
        portion.endAyah,
      ],
      [
        expectedStart.startSurahId,
        expectedStart.startAyah,
        expectedEnd.endSurahId,
        expectedEnd.endAyah,
      ],
    );
  }

  expectValid(plan);
});

check("29-Day derived Surah/Ayah boundaries match all 29 page ranges", () => {
  const plan = build29DaySurahSchedule();
  assert.deepEqual(
    plan.portions.map((portion) => [
      portion.startSurahId,
      portion.startAyah,
      portion.endSurahId,
      portion.endAyah,
    ]),
    EXPECTED_29_DAY_DERIVED_BOUNDARIES,
  );
  assert.deepEqual(
    plan.portions.slice(0, 4).map(({ title }) => title),
    [
      "Al-Fatihah & First Half of Al-Baqarah",
      "Second Half of Al-Baqarah",
      "Ali Imran",
      "An-Nisa",
    ],
  );
  // The page range remains authoritative even when its last Ayah is short of the named Surah end.
  assert.deepEqual(
    [
      plan.portions[3].endSurahId,
      plan.portions[3].endAyah,
      plan.portions[4].startSurahId,
      plan.portions[4].startAyah,
    ],
    [4, 175, 4, 176],
  );
});

check("7-Day plan preserves all Surah groups and allocates page 106 only to Day 1", () => {
  const plan = build7DayQuranSchedule();
  assert.equal(SEVEN_DAY_RAW.length, 7);
  assert.deepEqual(
    SEVEN_DAY_RAW.map(({ startSurahId, endSurahId, exampleWeekday, suppliedPages }) => [
      startSurahId,
      endSurahId,
      exampleWeekday,
      suppliedPages,
    ]),
    EXPECTED_7_DAY_GROUPS,
  );
  assert.deepEqual(
    plan.portions.map(({ startSurahId, endSurahId }) => [startSurahId, endSurahId]),
    EXPECTED_7_DAY_GROUPS.map(([start, end]) => [start, end]),
  );

  const first = plan.portions[0];
  const second = plan.portions[1];
  assert.deepEqual(
    [first.physicalStartPage, first.physicalEndPage, first.dailyPageTarget],
    [1, 106, 106],
  );
  assert.deepEqual(
    [second.physicalStartPage, second.physicalEndPage, second.physicalPagesTouched],
    [106, 207, 102],
  );
  assert.deepEqual(
    [second.targetStartPage, second.targetEndPage, second.dailyPageTarget],
    [107, 207, 101],
  );
  assert.match(second.sharedBoundaryNote ?? "", /page 106 is allocated to Day 1/);
  assert.deepEqual(
    plan.portions.map(({ dailyPageTarget }) => dailyPageTarget),
    [106, 101, 74, 85, 79, 72, 87],
  );
  const validation = validateReadingSchedule(plan);
  assert.equal(validation.valid, true, validation.errors.join("\n"));
  assert.equal(validation.summary.actualTargetPageSum, 604);
  assert.equal(validation.summary.expectedTotalPages, 604);
});

check("Salah allocations always sum exactly, remain balanced, and support rest days", () => {
  for (let dailyTarget = 0; dailyTarget <= 250; dailyTarget += 1) {
    const allocations = distributeDailyPagesAcrossSalah(dailyTarget);
    assert.equal(allocations.length, 5);
    assert.equal(allocations.reduce((sum, pages) => sum + pages, 0), dailyTarget);
    assert.ok(Math.max(...allocations) - Math.min(...allocations) <= 1);
    assert.deepEqual(allocations, [...allocations].sort((a, b) => b - a));
  }

  assert.deepEqual(distributeDailyPagesAcrossSalah(0), [0, 0, 0, 0, 0]);
  assert.deepEqual(distributeDailyPagesAcrossSalah(1), [1, 0, 0, 0, 0]);
  assert.deepEqual(distributeDailyPagesAcrossSalah(20), [4, 4, 4, 4, 4]);
  assert.deepEqual(distributeDailyPagesAcrossSalah(24), [5, 5, 5, 5, 4]);
  assert.deepEqual(distributeDailyPagesAcrossSalah(106), [22, 21, 21, 21, 21]);

  const restPlan = buildCustomSchedule({ durationDays: 700, completions: 1 });
  for (const restDay of restPlan.portions.filter(({ isRestDay }) => isRestDay)) {
    assert.equal(restDay.dailyPageTarget, 0);
    assert.deepEqual(restDay.salahAllocations, [0, 0, 0, 0, 0]);
  }
});

check("custom plans cover multiple Khatms and wrap physical pages without losing cumulative progress", () => {
  const plan = buildCustomSchedule({ durationDays: 60, completions: 2 });
  assert.equal(plan.totalTargetPages, 1_208);
  assert.equal(plan.portions.reduce((sum, portion) => sum + portion.dailyPageTarget, 0), 1_208);
  assert.equal(plan.portions[0].cumulativeStartPage, 1);
  assert.equal(plan.portions.at(-1)?.cumulativeEndPage, 1_208);
  assert.ok(plan.portions.every((portion) => portion.dailyPageTarget === 20 || portion.dailyPageTarget === 21));
  assert.deepEqual(
    [cumulativeToMushafPage(1), cumulativeToMushafPage(604), cumulativeToMushafPage(605), cumulativeToMushafPage(1_208), cumulativeToMushafPage(1_209)],
    [1, 604, 1, 604, 1],
  );
  assert.deepEqual(
    [cumulativeToKhatmNumber(1), cumulativeToKhatmNumber(604), cumulativeToKhatmNumber(605), cumulativeToKhatmNumber(1_208), cumulativeToKhatmNumber(1_209)],
    [1, 1, 2, 2, 3],
  );
  const validation = validateReadingSchedule(plan);
  assert.equal(validation.valid, true, validation.errors.join("\n"));
  assert.equal(validation.summary.actualTargetPageSum, 1_208);
});

check("custom plans evenly distribute zero-page rest days when duration exceeds total pages", () => {
  const plan = buildCustomSchedule({ durationDays: 700, completions: 1 });
  const result = validateReadingSchedule(plan);
  const restDays = plan.portions.filter(({ isRestDay }) => isRestDay);
  const readingDays = plan.portions.filter(({ dailyPageTarget }) => dailyPageTarget > 0);

  assert.equal(result.valid, true, result.errors.join("\n"));
  assert.equal(plan.totalTargetPages, 604);
  assert.equal(restDays.length, 96);
  assert.equal(readingDays.length, 604);
  assert.ok(plan.portions.every((portion) => portion.dailyPageTarget <= 1));

  const readingDayNumbers = readingDays.map(({ day }) => day);
  const largestGap = Math.max(
    ...readingDayNumbers.slice(1).map((day, index) => day - readingDayNumbers[index]),
  );
  assert.equal(largestGap, 2);
  assert.equal(restDays[0].day, 1);
  assert.equal(restDays.at(-1)?.day, 693);
  expectValid(plan);
});

check("custom plans flag days that cross a Khatm boundary", () => {
  const plan = buildCustomSchedule({ durationDays: 7, completions: 2 });
  const crossingPortions = plan.portions.filter(({ crossesKhatmBoundary }) => crossesKhatmBoundary);
  assert.ok(crossingPortions.length > 0);
  assert.ok(crossingPortions.every((portion) => (portion.khatmNumber ?? 0) < 2));
  assert.ok(
    crossingPortions.every(
      (portion) => (portion.cumulativeStartPage ?? 0) <= 604 && (portion.cumulativeEndPage ?? 0) > 604,
    ),
  );
  expectValid(plan);
});

check("invalid target, duration, and completion inputs are rejected", () => {
  const invalidTargets = [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, "5"];
  for (const target of invalidTargets) {
    expectInvalidInput(() =>
      distributeDailyPagesAcrossSalah(target as unknown as number),
    );
  }

  const invalidDurations = [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER, "60"];
  for (const durationDays of invalidDurations) {
    expectInvalidInput(() =>
      buildCustomSchedule({
        durationDays,
        completions: 1,
      } as unknown as CustomScheduleConfig),
    );
  }

  const invalidCompletionCounts = [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER, "2"];
  for (const completions of invalidCompletionCounts) {
    expectInvalidInput(() =>
      buildCustomSchedule({
        durationDays: 60,
        completions,
      } as unknown as CustomScheduleConfig),
    );
  }

  expectInvalidInput(() => buildCustomSchedule(null as unknown as CustomScheduleConfig));
});

check("schedule validator reports page-total, duration, Salah, boundary, and rest-day errors", () => {
  const valid = buildCustomSchedule({ durationDays: 60, completions: 1 });

  const wrongTotal = structuredClone(valid);
  wrongTotal.totalTargetPages = 603;
  assert.ok(validateReadingSchedule(wrongTotal).errors.some((error) => error.includes("totalTargetPages")));

  const wrongDuration = structuredClone(valid);
  wrongDuration.durationDays = 59;
  assert.ok(validateReadingSchedule(wrongDuration).errors.some((error) => error.includes("Portion count")));

  const wrongSalah = structuredClone(valid);
  wrongSalah.portions[0].salahAllocations[0] += 1;
  assert.ok(validateReadingSchedule(wrongSalah).errors.some((error) => error.includes("Salah allocations sum")));

  const brokenContinuity = structuredClone(valid);
  brokenContinuity.portions[1].cumulativeStartPage = 13;
  assert.ok(validateReadingSchedule(brokenContinuity).errors.some((error) => error.includes("not contiguous")));

  const invalidAyah = structuredClone(valid);
  invalidAyah.portions[0].startAyah = 0;
  assert.ok(validateReadingSchedule(invalidAyah).errors.some((error) => error.includes("out-of-range startAyah")));

  const invalidRestDay = structuredClone(buildCustomSchedule({ durationDays: 700, completions: 1 }));
  invalidRestDay.portions[0].salahAllocations = [0, 0, 1, 0, 0];
  invalidRestDay.portions[0].physicalPagesTouched = 1;
  assert.ok(validateReadingSchedule(invalidRestDay).errors.some((error) => error.includes("Salah allocations sum")));
  assert.ok(validateReadingSchedule(invalidRestDay).errors.some((error) => error.includes("rest day")));

  expectValid(valid);
});

check("remaining-page plans subtract prior progress and continue from the current physical page", () => {
  const calculation = calculateRemainingPagePlan(1_208, 605, 602);
  assert.deepEqual(calculation, {
    targetPages: 1_208,
    completedPages: 605,
    remainingPages: 603,
    startPage: 603,
  });

  const wrappedProgress = calculateRemainingPagePlan(1_208, 605, 1);
  assert.equal(wrappedProgress.remainingPages, 603);
  assert.equal(wrappedProgress.startPage, 2);

  const plan = buildReadingSchedulePlan({
    scheduleId: "custom",
    scheduleType: "custom",
    startDate: "2026-12-13",
    durationDays: 7,
    completions: 2,
    remainingPages: calculation.remainingPages,
    startPage: calculation.startPage,
    completedPagesBeforePlan: calculation.completedPages,
    segmentId: "remaining-segment",
    baselineSalatPages: {},
  });
  assert.equal(plan.totalTargetPages, 603);
  assert.equal(plan.portions.reduce((sum, portion) => sum + portion.dailyPageTarget, 0), 603);
  assert.equal(plan.portions[0].targetStartPage, 603);
  assert.equal(plan.portions[0].targetEndPage, 84);
  assert.equal(plan.portions[0].cumulativeStartPage, 606);
  assert.equal(plan.portions.at(-1)?.cumulativeEndPage, 1_208);
  assert.ok(plan.portions.every((portion) =>
    portion.targetStartPage === null || (portion.targetStartPage >= 1 && portion.targetStartPage <= 604),
  ));
  assert.ok(plan.portions.every((portion) =>
    portion.targetEndPage === null || (portion.targetEndPage >= 1 && portion.targetEndPage <= 604),
  ));
  const remainingValidation = validateReadingSchedule(plan);
  assert.equal(remainingValidation.valid, true, remainingValidation.errors.join("\n"));
  assert.equal(remainingValidation.summary.actualTargetPageSum, 603);
  assert.equal(remainingValidation.summary.expectedTotalPages, 603);
});

check("remaining-page plans preserve zero-page rest days and daily Salah totals", () => {
  const plan = buildReadingSchedulePlan({
    scheduleId: "custom",
    scheduleType: "custom",
    startDate: "2026-12-13",
    durationDays: 5,
    completions: 1,
    remainingPages: 2,
    startPage: 603,
    completedPagesBeforePlan: 602,
    segmentId: "two-page-segment",
    baselineSalatPages: {},
  });
  assert.equal(plan.restDayCount, 3);
  assert.equal(plan.portions.filter((portion) => portion.isRestDay).length, 3);
  assert.deepEqual(getReadingPlanPortion({
    scheduleId: "custom",
    scheduleType: "custom",
    startDate: "2026-12-13",
    durationDays: 5,
    completions: 1,
    remainingPages: 2,
    startPage: 603,
    completedPagesBeforePlan: 602,
    segmentId: "two-page-segment",
    baselineSalatPages: {},
  }, 3)?.salahAllocations, [1, 0, 0, 0, 0]);
  const restValidation = validateReadingSchedule(plan);
  assert.equal(restValidation.valid, true, restValidation.errors.join("\n"));
  assert.equal(restValidation.summary.actualTargetPageSum, 2);
});

check("a completed target remains complete instead of silently restarting", () => {
  const complete = calculateRemainingPagePlan(604, 605, 1);
  assert.equal(complete.remainingPages, 0);
  assert.equal(complete.completedPages, 605);
  assert.equal(complete.startPage, 2);
});

check("remaining-page plans reject durations that exceed the supported bound", () => {
  expectInvalidInput(() => buildReadingSchedulePlan({
    scheduleId: "custom",
    scheduleType: "custom",
    startDate: "2026-12-13",
    durationDays: 10_001,
    completions: 1,
    remainingPages: 10,
    startPage: 1,
    completedPagesBeforePlan: 0,
    segmentId: "too-long",
    baselineSalatPages: {},
  }));
});

check("all generated schedule Ayah endpoints are valid local Surah positions", () => {
  const plans = [
    buildMonthlyJuzSchedule(),
    build29DaySurahSchedule(),
    build7DayQuranSchedule(),
    buildCustomSchedule({ durationDays: 60, completions: 2 }),
  ];

  for (const plan of plans) {
    for (const portion of plan.portions) {
      if (portion.isRestDay) continue;
      assert.ok(portion.startSurahId !== null && portion.startAyah !== null);
      assert.ok(portion.endSurahId !== null && portion.endAyah !== null);
      assert.ok(portion.startSurahId >= 1 && portion.endSurahId <= 114);
      assert.ok(portion.startAyah >= 1 && portion.endAyah >= 1);
      assert.ok(portion.startAyah <= getSurah(portion.startSurahId).verses);
      assert.ok(portion.endAyah <= getSurah(portion.endSurahId).verses);
      assert.ok(portion.physicalPagesTouched <= TOTAL_MUSHAF_PAGES);
    }
  }
});

console.log(`Reading schedule unit tests passed: ${testsPassed}`);
