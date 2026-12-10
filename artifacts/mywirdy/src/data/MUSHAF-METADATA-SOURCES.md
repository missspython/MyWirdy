# Madinah Mushaf Page Metadata: Sources and Verification

## Metadata file and structure

The application's Madinah Mushaf page mapping is stored in
`artifacts/mywirdy/src/data/mushaf-pages.json`.

The file contains 604 entries. Each entry is a pair
`[surahNumber, startingAyah]`, and its zero-based array position plus one is
the Madinah Mushaf page number (1–604). Each pair identifies the first Ayah
shown on that page.

A page's ending reference is derived from the next page's starting reference:
the page ends at the immediately preceding Ayah in Quran order. For page 604,
the ending reference is the final Ayah of the Quran, Surah 114, Ayah 6. This
rule must handle a next-page start in a new Surah; in that case, the preceding
page ends at the last Ayah of the previous Surah.

## Reported external metadata verification

The reported audit compared all 604 page-start references in the JSON against
AlQuran Cloud metadata and found zero mismatches.

The reported audit also checked all 6,236 Ayahs across all 114 Surahs against
their page assignments using Quran.com API v4 and found zero discrepancies.

Tanzil was suggested as a possible verification source but was not accessed
during the reported audit. It was not part of either comparison above.

## Visual verification against the reference PDF

The reference PDF used for the visual audit is
`references/madinah_mushaf_604_pages.pdf`.

- First audit: 119 unique PDF pages were visually inspected.
- Second audit: the remaining 485 unique PDF pages were visually inspected.
- Combined result: all 604 unique PDF pages were visually inspected.
- Reported discrepancies: zero.
- Pages that could not be confidently verified: zero.

The comparisons checked the visible first and last Surah/Ayah references on
each page against the page mapping. The visual audit used the PDF itself as the
reference and was not inferred solely from external API metadata.

## Verification limitations

These results record the automated metadata comparisons and visual inspection
reported for this project. They are not an independent third-party
certification of the page mapping or of the underlying sources.

## Application usage and reference-PDF handling

- Use `mushaf-pages.json` as the application's source for Madinah Mushaf page
  mapping.
- Support both lookup directions:
  - Surah/Ayah → Madinah Mushaf page.
  - Madinah Mushaf page → starting and ending Surah/Ayah references.
- Calculate each ending reference from the next page's starting reference,
  including when that start is in a different Surah. Page 604 ends at Surah
  114, Ayah 6.
- Treat `references/madinah_mushaf_604_pages.pdf` as an internal development
  reference only. Do not include it in the application bundle, expose it
  through a public URL, or commit it to GitHub.
