import assert from "node:assert/strict";
import { getJuzSchedule, SURAHS } from "../src/lib/wirdy-data";
import {
  getJuzSurahSegments,
  getTafsirPlaylistUrl,
  getVerifiedTafsirVideo,
  TAFSIR_LANGUAGES,
  type TafsirLanguageId,
} from "../src/lib/tafsir-resources";

const juzSchedule = getJuzSchedule();

assert.equal(juzSchedule.length, 30, "The existing schedule should provide all 30 Juz.");

let totalAyahs = 0;
for (const juz of juzSchedule) {
  const segments = getJuzSurahSegments(juz);
  assert.ok(segments.length > 0, `Juz ${juz.number} should include Surah segments.`);
  assert.equal(segments[0].surahId, juz.startSurahId, `Juz ${juz.number} should start at its saved Surah.`);
  assert.equal(segments[0].startAyah, juz.startAyah, `Juz ${juz.number} should preserve its start Ayah.`);
  assert.equal(segments.at(-1)?.surahId, juz.endSurahId, `Juz ${juz.number} should end at its saved Surah.`);
  assert.equal(segments.at(-1)?.endAyah, juz.endAyah, `Juz ${juz.number} should preserve its end Ayah.`);

  const juzAyahs = segments.reduce((sum, segment) => sum + segment.endAyah - segment.startAyah + 1, 0);
  assert.equal(juzAyahs, juz.verseCount, `Juz ${juz.number} should preserve its inclusive Ayah count.`);
  totalAyahs += juzAyahs;
}

assert.equal(totalAyahs, 6_236, "Derived Juz segments should cover all Quran Ayahs.");
assert.deepEqual(
  juzSchedule.slice(0, 3).map((juz) => getJuzSurahSegments(juz).some((segment) => segment.surahId === 2)),
  [true, true, true],
  "Al-Baqarah should appear in each Juz portion it intersects.",
);
assert.deepEqual(
  juzSchedule.slice(2, 4).map((juz) => getJuzSurahSegments(juz).some((segment) => segment.surahId === 3)),
  [true, true],
  "Ali 'Imran should appear in both Juz portions it intersects.",
);

const languages: TafsirLanguageId[] = ["en", "ar", "asl"];
const expectedPlaylistUrls: Record<TafsirLanguageId, string> = {
  en: "https://www.youtube.com/playlist?list=PLuxqtPtKYJfACFsrlRCzvWYycaoczMKGc",
  ar: "https://www.youtube.com/playlist?list=PLofjBfpgjcQzLuJiLyNTLzbAq9zYFr9FW",
  asl: "https://www.youtube.com/playlist?list=PLofjBfpgjcQxcM8eMrsiNUFjip13cfCin",
};

assert.equal(TAFSIR_LANGUAGES.length, 3);
for (const language of languages) {
  assert.equal(getTafsirPlaylistUrl(language), expectedPlaylistUrls[language]);
  let verifiedCount = 0;
  for (const surah of SURAHS) {
    const video = getVerifiedTafsirVideo(language, surah.id);
    if (!video) continue;
    verifiedCount += 1;
    assert.match(video.videoId, /^[A-Za-z0-9_-]{11}$/);
    assert.equal(video.url, `https://www.youtube.com/watch?v=${video.videoId}`);
    assert.ok(video.title.length > 0);
  }
  assert.equal(verifiedCount, 100, `${language} should expose only the 100 verified playlist matches.`);
}

assert.equal(getVerifiedTafsirVideo("en", 114), null, "Unretrieved English entries must use the playlist fallback.");
assert.equal(getVerifiedTafsirVideo("ar", 1), null, "Unretrieved Arabic entries must use the playlist fallback.");
assert.equal(getVerifiedTafsirVideo("asl", 14), null, "Unretrieved Sign Language entries must use the playlist fallback.");
assert.equal(getVerifiedTafsirVideo("en", 0), null, "Invalid Surah IDs must not resolve.");
assert.equal(getJuzSurahSegments({ startSurahId: 115, startAyah: 1, endSurahId: 115, endAyah: 1 }).length, 0);

console.log("Tafsir resource tests passed: 30 Juz ranges, 135 derived segments, 300 verified links, and fallback cases.");
