import assert from "node:assert/strict";
import {
  EMPTY_DATA,
  isValidWirdyData,
  type ReadingPlanSelection,
  type WirdyData,
} from "../src/lib/wirdy-data.ts";

let testsPassed = 0;

function check(name: string, assertion: () => void): void {
  assertion();
  testsPassed += 1;
  console.log(`PASS ${name}`);
}

const legacyData: WirdyData = {
  ...structuredClone(EMPTY_DATA),
  readingEntries: [
    {
      id: "saved-position",
      surahId: 3,
      ayah: 93,
      page: 62,
      date: "2026-12-13",
      notes: "Saved reading position",
      pagesLogged: 2,
    },
  ],
  audioBookmarks: [
    {
      id: "saved-audio",
      type: "youtube",
      source: "https://www.youtube.com/watch?v=example",
      reciter: "Reciter",
      surahId: 3,
      ayah: 93,
      seconds: 45,
      notes: "Saved bookmark",
    },
  ],
  goalStartDate: "2026-12-01",
  portionTargets: [2, 3, 4, 5, 6],
  portionChecks: { "2026-12-13": [true, false, true, false, true] },
  portionPages: { "2026-12-13": [2, 3, 4, 5, 6] },
  juzCompleted: [1, 2, 3],
};

function withPlan(overrides: Partial<ReadingPlanSelection> = {}): ReadingPlanSelection {
  return {
    scheduleId: "custom",
    scheduleType: "custom",
    startDate: "2026-12-13",
    durationDays: 60,
    completions: 2,
    ...overrides,
  };
}

function savedDataWithPlan(plan: unknown): unknown {
  return { ...structuredClone(legacyData), readingPlan: plan };
}

check("legacy version-1 data remains valid without a readingPlan field", () => {
  assert.equal(Object.hasOwn(legacyData, "readingPlan"), false);
  assert.equal(legacyData.version, 1);
  assert.equal(isValidWirdyData(legacyData), true);

  const legacyBackupRoundTrip: unknown = JSON.parse(JSON.stringify(legacyData));
  assert.equal(isValidWirdyData(legacyBackupRoundTrip), true);
  assert.equal(Object.hasOwn(legacyBackupRoundTrip as object, "readingPlan"), false);
});

check("adding an optional readingPlan preserves existing version-1 progress and bookmarks", () => {
  const before = JSON.stringify(legacyData);
  const selected = {
    ...structuredClone(legacyData),
    readingPlan: withPlan(),
  };

  assert.equal(isValidWirdyData(selected), true);
  assert.deepEqual(selected.readingEntries, legacyData.readingEntries);
  assert.deepEqual(selected.audioBookmarks, legacyData.audioBookmarks);
  assert.deepEqual(selected.portionTargets, legacyData.portionTargets);
  assert.deepEqual(selected.portionChecks, legacyData.portionChecks);
  assert.deepEqual(selected.portionPages, legacyData.portionPages);
  assert.deepEqual(selected.juzCompleted, legacyData.juzCompleted);
  assert.equal(selected.goalStartDate, legacyData.goalStartDate);
  assert.equal(JSON.stringify(legacyData), before);
});

check("valid preset and custom reading-plan selections survive backup round trips", () => {
  const selections: ReadingPlanSelection[] = [
    {
      scheduleId: "29-day-surah",
      scheduleType: "surah-grouped",
      startDate: "2026-12-13",
      durationDays: 29,
      completions: 1,
    },
    {
      scheduleId: "monthly-juz",
      scheduleType: "juz-by-juz",
      startDate: "2026-12-13",
      durationDays: 30,
      completions: 1,
    },
    {
      scheduleId: "7-day-quran",
      scheduleType: "weekly-surah",
      startDate: "2026-12-13",
      durationDays: 7,
      completions: 1,
    },
    withPlan({ durationDays: 700, completions: 2 }),
  ];

  for (const readingPlan of selections) {
    const exported = JSON.stringify({ ...structuredClone(legacyData), readingPlan });
    const imported: unknown = JSON.parse(exported);
    assert.equal(isValidWirdyData(imported), true, readingPlan.scheduleId);
    assert.deepEqual((imported as WirdyData).readingPlan, readingPlan);
    assert.deepEqual((imported as WirdyData).readingEntries, legacyData.readingEntries);
    assert.deepEqual((imported as WirdyData).audioBookmarks, legacyData.audioBookmarks);
  }
});

check("recalculated remaining plans round-trip without replacing version-1 history", () => {
  const remainingPlan: ReadingPlanSelection = {
    scheduleId: "custom",
    scheduleType: "custom",
    startDate: "2026-12-13",
    durationDays: 30,
    completions: 2,
    remainingPages: 603,
    startPage: 63,
    completedPagesBeforePlan: 605,
    segmentId: "new-plan-segment",
    baselineSalatPages: { "2026-12-13:0": 3 },
  };
  const selected = {
    ...structuredClone(legacyData),
    readingPlan: remainingPlan,
  };
  assert.equal(isValidWirdyData(selected), true);
  assert.deepEqual(selected.readingEntries, legacyData.readingEntries);
  assert.deepEqual(selected.audioBookmarks, legacyData.audioBookmarks);
  assert.deepEqual(selected.portionChecks, legacyData.portionChecks);
  assert.deepEqual(selected.portionPages, legacyData.portionPages);
  assert.deepEqual(selected.juzCompleted, legacyData.juzCompleted);

  const restored: unknown = JSON.parse(JSON.stringify(selected));
  assert.equal(isValidWirdyData(restored), true);
  assert.deepEqual((restored as WirdyData).readingPlan, remainingPlan);
  assert.deepEqual((restored as WirdyData).readingEntries, legacyData.readingEntries);
  assert.deepEqual((restored as WirdyData).audioBookmarks, legacyData.audioBookmarks);
});

check("invalid readingPlan IDs, types, dates, durations, and completion counts are rejected", () => {
  const invalidPlans = [
    withPlan({ scheduleId: "unknown" as ReadingPlanSelection["scheduleId"] }),
    withPlan({ scheduleType: "weekly-surah" }),
    withPlan({ startDate: "2026-02-30" }),
    withPlan({ durationDays: 0 }),
    withPlan({ durationDays: 1.5 }),
    withPlan({ durationDays: Number.MAX_SAFE_INTEGER + 1 }),
    withPlan({ durationDays: Number.MAX_SAFE_INTEGER, completions: 1 }),
    withPlan({ completions: 0 }),
    withPlan({ completions: 1.5 }),
    withPlan({ completions: Number.MAX_SAFE_INTEGER }),
    withPlan({ scheduleId: "29-day-surah", scheduleType: "surah-grouped", durationDays: 30 }),
    withPlan({ scheduleId: "monthly-juz", scheduleType: "juz-by-juz", completions: 2 }),
  ];

  for (const readingPlan of invalidPlans) {
    assert.equal(isValidWirdyData(savedDataWithPlan(readingPlan)), false);
  }

  const invalidRemainingPlans = [
    { ...withPlan(), durationDays: 10_001, remainingPages: 5, startPage: 1, completedPagesBeforePlan: 0, segmentId: "segment", baselineSalatPages: {} },
    { ...withPlan(), remainingPages: 0, startPage: 1, completedPagesBeforePlan: 0, segmentId: "segment", baselineSalatPages: {} },
    { ...withPlan(), remainingPages: 5, completedPagesBeforePlan: 0, segmentId: "segment", baselineSalatPages: {} },
    { ...withPlan(), remainingPages: 5, startPage: 605, completedPagesBeforePlan: 0, segmentId: "segment", baselineSalatPages: {} },
    { ...withPlan(), remainingPages: 5, startPage: 1, completedPagesBeforePlan: -1, segmentId: "segment", baselineSalatPages: {} },
    { ...withPlan(), remainingPages: 5, startPage: 1, completedPagesBeforePlan: 0, segmentId: "", baselineSalatPages: {} },
    { ...withPlan(), remainingPages: 5, startPage: 1, completedPagesBeforePlan: 0, segmentId: "segment", baselineSalatPages: { invalid: 2 } },
  ];
  for (const readingPlan of invalidRemainingPlans) {
    assert.equal(isValidWirdyData(savedDataWithPlan(readingPlan)), false);
  }

  assert.equal(isValidWirdyData(savedDataWithPlan(null)), false);
  assert.equal(isValidWirdyData(savedDataWithPlan("custom")), false);
  assert.equal(isValidWirdyData(savedDataWithPlan({})), false);
});

console.log(`Reading plan persistence tests passed: ${testsPassed}`);
