import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EMPTY_DATA,
  MUSHAF_PAGES,
  SURAHS,
  TOTAL_AYAHS,
  TOTAL_MUSHAF_PAGES,
  applySalatReadingChange,
  getEntryPage,
  getMushafPage,
  getMushafPageRange,
  getOverallProgress,
  getLatestReadingEntry,
} from "../src/lib/wirdy-data.ts";

type AuditBoundary = {
  page_number: number;
  first_verse_key: string;
  last_verse_key: string;
};

const audit = JSON.parse(
  readFileSync(
    new URL(
      "../../api-server/reports/quran-foundation-production-mushaf-1-qcf-v2-page-boundaries.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as { pageBoundaries: AuditBoundary[] };

let testsPassed = 0;
function check(name: string, assertion: () => void): void {
  assertion();
  testsPassed += 1;
  console.log(`PASS ${name}`);
}

function ordinal(surahId: number, ayah: number): number {
  const surah = SURAHS.find((item) => item.id === surahId);
  assert.ok(surah, `Surah ${surahId} exists`);
  assert.ok(ayah >= 1 && ayah <= surah.verses, `${surahId}:${ayah} is a valid Ayah`);
  return SURAHS
    .filter((item) => item.id < surahId)
    .reduce((total, item) => total + item.verses, ayah);
}

check("has exactly 604 valid, strictly ordered QCF V2 page starts", () => {
  assert.equal(MUSHAF_PAGES.length, 604);
  assert.equal(TOTAL_MUSHAF_PAGES, 604);
  assert.deepEqual(MUSHAF_PAGES[0], [1, 1]);

  let previous = 0;
  for (const [surahId, ayah] of MUSHAF_PAGES) {
    assert.ok(Number.isInteger(surahId) && Number.isInteger(ayah));
    const current = ordinal(surahId, ayah);
    assert.ok(current > previous, `Page start ${surahId}:${ayah} follows the previous page`);
    previous = current;
  }
});

check("all 604 computed page boundaries exactly match the saved Production audit", () => {
  assert.equal(audit.pageBoundaries.length, 604);
  for (let index = 0; index < 604; index += 1) {
    const page = getMushafPageRange(index + 1);
    const boundary = audit.pageBoundaries[index];
    assert.equal(boundary.page_number, index + 1);
    assert.equal(boundary.first_verse_key, `${page.startSurahId}:${page.startAyah}`);
    assert.equal(boundary.last_verse_key, `${page.endSurahId}:${page.endAyah}`);
  }
});

check("page ranges cover all 6,236 Ayahs contiguously with no gaps or overlaps", () => {
  assert.equal(TOTAL_AYAHS, 6_236);
  const counts = new Map(SURAHS.map((surah) => [
    surah.id,
    new Uint8Array(surah.verses + 1),
  ]));
  let previousEnd = 0;

  for (let pageNumber = 1; pageNumber <= 604; pageNumber += 1) {
    const range = getMushafPageRange(pageNumber);
    const start = ordinal(range.startSurahId, range.startAyah);
    const end = ordinal(range.endSurahId, range.endAyah);
    assert.equal(start, previousEnd + 1, `Page ${pageNumber} starts immediately after the prior page`);
    assert.ok(end >= start, `Page ${pageNumber} has an ordered boundary`);
    previousEnd = end;

    for (const segment of range.segments) {
      const surahCounts = counts.get(segment.surahId);
      assert.ok(surahCounts);
      for (let ayah = segment.startAyah; ayah <= segment.endAyah; ayah += 1) {
        surahCounts[ayah] += 1;
      }
    }
  }

  assert.equal(previousEnd, TOTAL_AYAHS);
  for (const [surahId, surahCounts] of counts) {
    for (let ayah = 1; ayah < surahCounts.length; ayah += 1) {
      assert.equal(surahCounts[ayah], 1, `Ayah ${surahId}:${ayah} appears on exactly one page`);
    }
  }
});

check("all 114 Surah pageStart and pageEnd values match the new page mapping", () => {
  assert.equal(SURAHS.length, 114);
  for (const surah of SURAHS) {
    assert.equal(surah.pageStart, getMushafPage(surah.id, 1), `${surah.name} pageStart`);
    assert.equal(surah.pageEnd, getMushafPage(surah.id, surah.verses), `${surah.name} pageEnd`);
  }
});

check("representative QCF V2 ranges on pages 585–598 match the verified edition", () => {
  const expected: Record<number, [string, string]> = {
    585: ["80:1", "80:40"],
    586: ["80:41", "81:29"],
    587: ["82:1", "83:4"],
    588: ["83:5", "83:33"],
    589: ["83:34", "84:24"],
    590: ["84:25", "85:22"],
    591: ["86:1", "87:10"],
    592: ["87:11", "88:22"],
    593: ["88:23", "89:22"],
    594: ["89:23", "90:18"],
    595: ["90:19", "92:9"],
    596: ["92:10", "94:2"],
    597: ["94:3", "96:12"],
    598: ["96:13", "98:5"],
  };

  for (const [pageNumber, [first, last]] of Object.entries(expected)) {
    const range = getMushafPageRange(Number(pageNumber));
    assert.equal(`${range.startSurahId}:${range.startAyah}`, first);
    assert.equal(`${range.endSurahId}:${range.endAyah}`, last);
  }
});

check("reading progress and Salah page calculations use QCF V2 boundaries", () => {
  const staleSavedPage = {
    id: "legacy-page-position",
    surahId: 80,
    ayah: 41,
    page: 585,
    date: "2026-01-01",
    notes: "Existing position",
  };
  assert.equal(getEntryPage(staleSavedPage), 586);

  const progress = getOverallProgress([{
    ...staleSavedPage,
    surahId: 80,
    ayah: 40,
    page: 585,
  }]);
  assert.equal(progress.pagesCompleted, 585);

  const current = {
    ...EMPTY_DATA,
    readingEntries: [{
      id: "before-salat",
      surahId: 79,
      ayah: 46,
      page: 584,
      date: "2026-01-01",
      notes: "Position before Salah pages",
    }],
  };
  const result = applySalatReadingChange(
    current,
    "2026-01-01",
    0,
    true,
    2,
    [4, 4, 4, 4, 4],
  );

  assert.equal(result.resultingPage, 586);
  assert.equal(result.actualPages, 2);
  const latest = getLatestReadingEntry(result.nextData.readingEntries);
  assert.ok(latest);
  assert.deepEqual(
    [getEntryPage(latest), latest.surahId, latest.ayah],
    [586, 81, 29],
  );
});

check("a Salah session can be saved and edited without duplicating pages", () => {
  const date = "2026-01-02";
  const targets = [4, 4, 4, 4, 4];
  const created = applySalatReadingChange(EMPTY_DATA, date, 0, true, 2, targets);
  assert.equal(created.actualPages, 2);
  assert.equal(created.resultingPage, 2);
  assert.equal(created.nextData.readingEntries.length, 1);
  assert.equal(created.nextData.portionChecks[date][0], true);

  const increased = applySalatReadingChange(created.nextData, date, 0, true, 5, targets);
  assert.equal(increased.actualPages, 5);
  assert.equal(increased.resultingPage, 5);
  assert.equal(increased.nextData.readingEntries.length, 1);

  const reduced = applySalatReadingChange(increased.nextData, date, 0, true, 3, targets);
  assert.equal(reduced.actualPages, 3);
  assert.equal(reduced.resultingPage, 3);
  assert.equal(reduced.nextData.readingEntries.length, 1);
  assert.equal(reduced.nextData.readingEntries[0].pagesLogged, 3);

  const cleared = applySalatReadingChange(reduced.nextData, date, 0, false, 0, targets);
  assert.equal(cleared.nextData.readingEntries.length, 0);
  assert.equal(cleared.nextData.portionChecks[date][0], false);
  assert.equal(cleared.resultingPage, 0);
});

console.log(`QCF V2 pagination and Salah session checks passed: ${testsPassed}`);
