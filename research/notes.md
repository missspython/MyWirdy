# Research Notes: MyWirdy Tafsir Playlist Coverage

**Status:** complete with extraction gaps
**Depth:** Quick

## Plan

- **Question:** Which verified individual Tafsir videos can be matched to each Surah included in MyWirdy’s 30 Juz?
- **Scope:** The three supplied playlists and existing local Surah/Juz boundaries. No media downloads and no application or Quran-data changes.
- **Audience:** MyWirdy owner, reviewing a future Tafsir resource feature.
- **Deliverable:** Source-cited report, ordered metadata, complete 30-Juz boundary map, explicit unresolved entries, proposed future data shape.

## Focus Areas

| # | Area | Status | Sources |
|---|---|---|---|
| 1 | English playlist metadata and Surah matches | 100/114 visible entries; 14 unresolved | S1, S4, S6 |
| 2 | Arabic playlist metadata and Surah matches | 100/114 visible entries; 14 unresolved | S2, S5 |
| 3 | Arabic Sign Language playlist metadata and Surah matches | 100/114 visible entries; 14 unresolved | S3, S5, S9 |
| 4 | Local Juz boundaries and complete mapping | complete; 30 ranges cover 6,236 Ayahs | local data |

## Coverage Checklist

- [x] Counted visible ordered entries, exact titles, IDs, and URLs; each page reports 114 while 100 records were retrieved.
- [x] Confirmed the 300 retrieved records are visible in the public playlist metadata; direct watch-page availability was not checked.
- [x] Derived all Surah/Ayah segments in each Juz from existing boundaries.
- [x] Matched retrieved records by explicit title number and name, not playlist order.
- [x] Produced the 30-Juz map, preserving repeated Surahs across boundaries.
- [x] Marked all 42 unretrieved playlist entries as unresolved, not absent or unavailable.
- [x] Proposed a Surah-level data shape that derives Juz output from current boundaries.

## Findings Log

### Playlist metadata

- English: page reports 114 episodes; 100 surfaced; titles matched 1–15 and 17–101. The other 14 are not retrieved; do not infer exact coverage.
- Arabic: page reports 114 videos; 100 surfaced; titles matched 114 down to 15. Other 14 not retrieved.
- Arabic Sign Language: page reports 114 videos; 100 surfaced; titles matched 114 down to 15. Other 14 not retrieved. A search result reported 111; direct page says 114.
- All 300 captured entries have unique IDs and a title-number/name match. No duplicates among IDs across the three captured lists. Ten English transliteration variants are listed in the report.
- A continuation item was present, but a read-only request returned HTTP 200 with no continuation items. This is not evidence of a permission restriction or missing/private records.
- No video or audio content was requested or downloaded.

### Local Juz boundaries

- Local Surah metadata has 114 records and 6,236 Ayahs. Juz metadata has 30 ordered inclusive ending boundaries and cumulative verse IDs.
- Starts were derived from the previous Juz end exactly as the existing calculation does; IDs cover 1–6,236 without gaps or overlaps, and verse counts sum to 6,236.
- The mapping preserves partial Surah segments and repeated Surahs across Juz boundaries.

## Conflicts & Open Questions

- Can the remaining 14 entries per playlist be obtained through an owner export or authorized paginated API?
- Is the Sign Language search result count of 111 stale or from another capture?
- Why does the separate English project page say channels are temporarily unavailable and list 71 videos while the supplied English page is visible and reports 114 episodes?
- Are the individual watch URLs currently playable? Not tested.

## Gaps

- Full retrieval of all 342 displayed entries is incomplete; 42 entries (14 per list) remain unresolved. The report does not claim the playlists are complete or all videos are available.
- No runtime feature or application change was made.
