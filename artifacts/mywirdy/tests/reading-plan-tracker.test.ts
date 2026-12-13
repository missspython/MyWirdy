import assert from "node:assert/strict";
import {
  applySalatReadingChange,
  EMPTY_DATA,
  getEntryPage,
  getMushafPageRange,
  getCumulativeReadingPlanPagesLogged,
  getBaselineSalatPages,
  getReadingPlanPagesLogged,
  isValidWirdyData,
  type ReadingEntry,
  type ReadingPlanSelection,
  type WirdyData,
} from "../src/lib/wirdy-data.ts";
import {
  buildReadingSchedulePlan,
  getReadingPlanDayNumber,
  getReadingPlanPortion,
} from "../src/lib/reading-schedules.ts";

let testsPassed = 0;

function check(name: string, assertion: () => void): void {
  assertion();
  testsPassed += 1;
  console.log(`PASS ${name}`);
}

const customPlan: ReadingPlanSelection = {
  scheduleId: "custom",
  scheduleType: "custom",
  startDate: "2026-01-02",
  durationDays: 60,
  completions: 2,
};

function makeReadingEntry(overrides: Partial<ReadingEntry>): ReadingEntry {
  const pageRange = getMushafPageRange(overrides.page ?? 1);
  return {
    id: "entry",
    surahId: pageRange.endSurahId,
    ayah: pageRange.endAyah,
    page: pageRange.page,
    date: "2026-01-01",
    notes: "",
    ...overrides,
  };
}

check("selected plan dates and dashboard portions follow the tested schedule", () => {
  const plan = buildReadingSchedulePlan(customPlan);
  assert.equal(getReadingPlanDayNumber(customPlan, "2026-01-01"), null);
  assert.equal(getReadingPlanDayNumber(customPlan, "2026-01-02"), 1);
  assert.equal(getReadingPlanDayNumber(customPlan, "2026-03-02"), 60);
  assert.equal(getReadingPlanDayNumber(customPlan, "2026-03-03"), null);
  assert.equal(getReadingPlanDayNumber(customPlan, "2026-02-30"), null);

  for (const day of [1, 2, 30, 31, 60]) {
    assert.deepEqual(
      getReadingPlanPortion(customPlan, day),
      plan.portions[day - 1],
    );
  }
  assert.equal(getReadingPlanPortion(customPlan, 0), null);
  assert.equal(getReadingPlanPortion(customPlan, 61), null);
});

check("five Salah targets are exactly the selected day's allocations, including rest days", () => {
  const plans: ReadingPlanSelection[] = [
    { scheduleId: "monthly-juz", scheduleType: "juz-by-juz", startDate: "2026-01-01", durationDays: 30, completions: 1 },
    { scheduleId: "29-day-surah", scheduleType: "surah-grouped", startDate: "2026-01-01", durationDays: 29, completions: 1 },
    { scheduleId: "7-day-quran", scheduleType: "weekly-surah", startDate: "2026-01-01", durationDays: 7, completions: 1 },
    customPlan,
  ];

  for (const selection of plans) {
    const wholePlan = buildReadingSchedulePlan(selection);
    for (const portion of wholePlan.portions) {
      const dashboardPortion = getReadingPlanPortion(selection, portion.day);
      assert.deepEqual(dashboardPortion?.salahAllocations, portion.salahAllocations);
      assert.equal(
        dashboardPortion?.salahAllocations.reduce((sum, pages) => sum + pages, 0),
        portion.dailyPageTarget,
      );
      if (portion.isRestDay) {
        assert.deepEqual(dashboardPortion?.salahAllocations, [0, 0, 0, 0, 0]);
      }
    }
  }

  const restDayPlan: ReadingPlanSelection = {
    scheduleId: "custom",
    scheduleType: "custom",
    startDate: "2026-01-01",
    durationDays: 700,
    completions: 1,
  };
  const restPlan = buildReadingSchedulePlan(restDayPlan);
  const firstRestDay = restPlan.portions.find((portion) => portion.isRestDay)!;
  assert.deepEqual(
    getReadingPlanPortion(restDayPlan, firstRestDay.day)?.salahAllocations,
    [0, 0, 0, 0, 0],
  );
});

check("multi-Khatm Salah logging wraps the physical Mushaf page and counts once", () => {
  const previousPosition = makeReadingEntry({
    id: "previous-position",
    page: 600,
    date: "2026-01-01",
    notes: "Before selected plan",
  });
  const data: WirdyData = {
    ...EMPTY_DATA,
    readingPlan: customPlan,
    readingEntries: [previousPosition],
    portionChecks: {},
    portionPages: {},
  };

  const fajr = applySalatReadingChange(data, "2026-01-02", 0, true, 10, [1, 1, 1, 1, 1]);
  assert.equal(fajr.actualPages, 10);
  assert.equal(getEntryPage(fajr.nextData.readingEntries[0]), 6);
  assert.equal(getReadingPlanPagesLogged(fajr.nextData), 10);

  const dhuhr = applySalatReadingChange(fajr.nextData, "2026-01-02", 1, true, 10, [1, 1, 1, 1, 1]);
  assert.equal(dhuhr.actualPages, 10);
  assert.equal(getEntryPage(dhuhr.nextData.readingEntries[0]), 16);
  assert.equal(getReadingPlanPagesLogged(dhuhr.nextData), 20);

  const duplicate = { ...dhuhr.nextData.readingEntries[1], id: "duplicate-entry" };
  const importedWithDuplicate: WirdyData = {
    ...dhuhr.nextData,
    readingEntries: [duplicate, ...dhuhr.nextData.readingEntries],
  };
  assert.equal(getReadingPlanPagesLogged(importedWithDuplicate), 20);
});

check("multi-Khatm sessions can log more than 604 pages safely", () => {
  const data: WirdyData = {
    ...EMPTY_DATA,
    readingPlan: customPlan,
    readingEntries: [
      makeReadingEntry({
        id: "previous-position",
        page: 600,
        date: "2026-01-01",
        notes: "Before selected plan",
      }),
    ],
  };
  const result = applySalatReadingChange(data, "2026-01-02", 0, true, 605, [0, 0, 0, 0, 0]);
  assert.equal(result.actualPages, 605);
  assert.equal(getEntryPage(result.nextData.readingEntries[0]), 601);
  assert.equal(getReadingPlanPagesLogged(result.nextData), 605);
  assert.equal(isValidWirdyData(result.nextData), true);
});

check("editing or unticking a multi-Khatm Salah record adjusts later position without double-counting", () => {
  const previousPosition = makeReadingEntry({
    id: "previous-position",
    page: 600,
    date: "2026-01-01",
    notes: "Before selected plan",
  });
  const base: WirdyData = {
    ...EMPTY_DATA,
    readingPlan: customPlan,
    readingEntries: [previousPosition],
  };
  const fajr = applySalatReadingChange(base, "2026-01-02", 0, true, 10, [0, 0, 0, 0, 0]);
  const dhuhr = applySalatReadingChange(fajr.nextData, "2026-01-02", 1, true, 10, [0, 0, 0, 0, 0]);

  const editedFajr = applySalatReadingChange(dhuhr.nextData, "2026-01-02", 0, true, 5, [0, 0, 0, 0, 0]);
  assert.equal(getEntryPage(editedFajr.nextData.readingEntries[1]), 1);
  assert.equal(getEntryPage(editedFajr.nextData.readingEntries[0]), 11);
  assert.equal(getReadingPlanPagesLogged(editedFajr.nextData), 15);

  const untickedFajr = applySalatReadingChange(editedFajr.nextData, "2026-01-02", 0, false, 0, [0, 0, 0, 0, 0]);
  assert.equal(getEntryPage(untickedFajr.nextData.readingEntries[0]), 6);
  assert.equal(getReadingPlanPagesLogged(untickedFajr.nextData), 10);
  assert.equal(untickedFajr.nextData.portionChecks["2026-01-02"][0], false);
});

check("single-Khatm plans keep the existing 604-page terminal behavior", () => {
  const singleKhatm: ReadingPlanSelection = {
    ...customPlan,
    completions: 1,
  };
  const data: WirdyData = {
    ...EMPTY_DATA,
    readingPlan: singleKhatm,
    readingEntries: [
      makeReadingEntry({
        id: "near-end",
        page: 600,
        date: "2026-01-01",
        notes: "Before selected plan",
      }),
    ],
  };
  const result = applySalatReadingChange(data, "2026-01-02", 0, true, 10, [0, 0, 0, 0, 0]);
  assert.equal(result.actualPages, 4);
  assert.equal(getEntryPage(result.nextData.readingEntries[0]), 604);
  assert.equal(getReadingPlanPagesLogged(result.nextData), 4);
});

check("recalculated plans exclude historical Salah pages and continue from the saved position", () => {
  const historicalFajr = makeReadingEntry({
    id: "historical-fajr",
    page: 602,
    date: "2026-12-13",
    salatKey: "2026-12-13:0",
    pagesLogged: 4,
    notes: "Original Fajr notes",
  });
  const remainingPlan: ReadingPlanSelection = {
    scheduleId: "custom",
    scheduleType: "custom",
    startDate: "2026-12-13",
    durationDays: 7,
    completions: 2,
    remainingPages: 603,
    startPage: 603,
    completedPagesBeforePlan: 605,
    segmentId: "remaining-plan-segment",
    baselineSalatPages: getBaselineSalatPages([historicalFajr]),
  };
  const data: WirdyData = {
    ...EMPTY_DATA,
    readingPlan: remainingPlan,
    readingEntries: [historicalFajr],
    portionChecks: { "2026-12-13": [true, false, false, false, false] },
    portionPages: { "2026-12-13": [4, 0, 0, 0, 0] },
  };

  assert.equal(getReadingPlanPagesLogged(data), 0);
  assert.equal(getCumulativeReadingPlanPagesLogged(data), 605);

  const dhuhr = applySalatReadingChange(data, "2026-12-13", 1, true, 2, [0, 0, 0, 0, 0]);
  assert.equal(getEntryPage(dhuhr.nextData.readingEntries[0]), 604);
  assert.equal(dhuhr.nextData.readingEntries[0].readingPlanSegmentId, remainingPlan.segmentId);
  assert.equal(getReadingPlanPagesLogged(dhuhr.nextData), 2);
  assert.equal(getCumulativeReadingPlanPagesLogged(dhuhr.nextData), 607);
  assert.equal(dhuhr.nextData.readingEntries[1].notes, "Original Fajr notes");
  assert.deepEqual(dhuhr.nextData.portionChecks["2026-12-13"], [true, true, false, false, false]);
  assert.equal(isValidWirdyData(dhuhr.nextData), true);

  const manualPosition = makeReadingEntry({
    id: "manual-position-after-rebase",
    page: 100,
    date: "2026-12-13",
    notes: "Manual position saved after the plan change",
  });
  const afterManualPosition = applySalatReadingChange({
    ...data,
    readingEntries: [manualPosition, historicalFajr],
  }, "2026-12-13", 1, true, 2, [0, 0, 0, 0, 0]);
  assert.equal(getEntryPage(afterManualPosition.nextData.readingEntries[0]), 102);
  assert.equal(afterManualPosition.nextData.readingEntries[0].readingPlanSegmentId, remainingPlan.segmentId);
  assert.equal(getReadingPlanPagesLogged(afterManualPosition.nextData), 2);
});

console.log(`Reading plan tracker tests passed: ${testsPassed}`);
