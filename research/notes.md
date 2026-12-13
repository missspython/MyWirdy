# Research Notes: MyWirdy Tafsir Playlist Coverage

**Status:** researching
**Depth:** Quick

## Plan

- **Question:** Which verified individual Tafsir videos can be matched to each Surah included in each of MyWirdy's 30 Juz?
- **Scope:** The three supplied YouTube playlists and the existing verified local Surah/Juz boundaries. No media downloads and no application or Quran-data changes.
- **Audience:** MyWirdy owner, reviewing a future Tafsir resource feature.
- **Deliverable:** A source-cited report, ordered playlist metadata, complete 30-Juz mapping, explicit gaps, and a proposed future data shape.

## Focus Areas

| # | Area | Status | Sources |
|---|---|---|---|
| 1 | English playlist metadata and Surah matches | pending | -- |
| 2 | Arabic playlist metadata and Surah matches | pending | -- |
| 3 | Arabic Sign Language playlist metadata and Surah matches | pending | -- |
| 4 | Local Juz boundaries and complete mapping | done | local project data |

## Coverage Checklist

- [ ] How many ordered entries can be retrieved from each playlist, with title, video ID, and individual URL?
- [ ] Which entries have a verifiable public/available status?
- [ ] What Surahs belong to each Juz according to the existing exact boundaries?
- [ ] Which videos match Surah names based on title and available metadata, and which require review?
- [ ] Does the final table include every Surah represented in all 30 Juz and each of the three languages?
- [ ] Which resources are missing, unavailable, uncertain, or only available as a whole-playlist fallback?
- [ ] What data structure can support a later read-only resource feature?

## Findings Log

### Playlist metadata

_Playlist retrieval and matching findings will be added after extraction._

### Local Juz boundaries

- `juzs.json` contains 30 ordered Juz records with inclusive ending Surah/Ayah boundaries and cumulative verse IDs.
- `wirdy-data.ts` derives each Juz start from the previous Juz end; `reading-schedules.ts` consumes those exact ranges.

## Conflicts & Open Questions

- Playlist titles may use Arabic, transliteration variants, introductory titles, or non-Surah content; playlist position will not determine a match.
- Public/available status may not be exposed by the metadata interface; any such cases will be reported rather than inferred.

## Gaps

- No playlist metadata has been retrieved yet.
