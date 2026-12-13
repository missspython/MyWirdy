# Madinah Mushaf Page Metadata: Sources and Verification

## MyWirdy pagination standard

MyWirdy's page mapping uses the **Modern Madinah Mushaf, QCF V2**, corresponding to Quran Foundation Content API Mushaf ID 1. Quran Foundation identifies this as a 604-page Madani layout. Page numbers are 1-based.

The previous bundled mapping followed the **classic 1405H Madinah Mushaf / QCF V1** pagination attributed in the earlier project audit to AlQuran Cloud. QCF V1 and QCF V2 are both 604-page Madinah layouts, but some page breaks differ. They must not be treated as interchangeable.

`artifacts/mywirdy/src/data/mushaf-pages.json` stores 604 `[surahNumber, startingAyah]` pairs. The pair at zero-based array index `i` starts Mushaf page `i + 1`. A page ends immediately before the next page's start in Quran order; page 604 ends at Surah 114, Ayah 6.

`artifacts/mywirdy/src/data/surahs.json` also stores each Surah's inclusive `pageStart` and `pageEnd`. Those values must agree with the page mapping.

## QCF V2 audit artifact

The complete Production page-boundary result is retained at:

`artifacts/api-server/reports/quran-foundation-production-mushaf-1-qcf-v2-page-boundaries.json`

It contains all 604 page numbers and their `first_verse_key` / `last_verse_key` boundaries, source metadata identifying Production Content API v4 and Mushaf ID 1 / QCF V2, validation results, and the comparison with the pre-migration local page starts. It contains metadata only, not Quran verse text or credentials.

The artifact records 25 changed page-start pairs and 579 unchanged pairs compared with the previous mapping. The 25 start changes account for 36 changed page ranges: eleven pages kept their own starting Ayah but had a different ending Ayah because the following page's start changed.

## Edition investigation and correction of prior audit notes

The previous documentation claimed the old local mapping had zero discrepancies against the 604-page reference PDF. That statement was incorrect: it conflated the old QCF V1 mapping with the QCF V2 edition in `references/madinah_mushaf_604_pages.pdf`.

The Production validation against Mushaf ID 1 found 36 page-range differences in the old mapping. All 36 affected pages were then inspected in the reference PDF; each printed boundary matched QCF V2 / Mushaf ID 1. The differences were edition changes, not gaps or overlaps. Both editions cover all 6,236 Ayahs across 604 pages.

The transition to QCF V2 changed 25 page-start pairs in `mushaf-pages.json` and six Surah `pageEnd` values in `surahs.json` (Surahs 80, 84, 88, 90, 94, and 96). All other page starts and Surah metadata were preserved.

## Post-migration verification

On 2026-12-13, the Production validator completed with **PASS** against Quran Foundation Production Mushaf ID 1:

- Chapters: 114/114 matched.
- Juz: 30/30 matched.
- Page boundaries: 604/604 matched; zero mismatches.
- Local consistency: zero Surah page-range mismatches and zero Juz boundary mismatches.
- Ayah coverage: all 6,236 Ayahs covered, with no gaps or overlaps in either page or Juz ranges.
- Verse text requested: no.

This result applies to the data and validator version used for that run; it is not an independent certification by Quran Foundation.

## Application usage and reference-PDF handling

- Use `mushaf-pages.json` as the source for Surah/Ayah-to-page and page-to-Surah/Ayah lookups.
- Derive each page's ending reference from the next page's starting reference, including when that start is in a new Surah.
- Derive stored reading-entry page numbers from the canonical Surah/Ayah coordinate so older saved page snapshots do not keep the former QCF V1 numbering.
- Treat `references/madinah_mushaf_604_pages.pdf` as an internal development reference only. Do not include it in the application bundle, expose it through a public URL, or commit it to GitHub.
