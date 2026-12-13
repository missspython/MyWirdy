import verifiedResourceData from "../data/tafsir-resources.json";
import { SURAHS, type JuzRange } from "./wirdy-data";

export type TafsirLanguageId = "en" | "ar" | "asl";

export type TafsirLanguageOption = {
  id: TafsirLanguageId;
  label: string;
  nativeLabel: string;
  dir?: "rtl";
  playlistUrl: string;
};

export type VerifiedTafsirVideo = {
  videoId: string;
  title: string;
  url: string;
};

export type JuzSurahSegment = {
  surahId: number;
  name: string;
  arabic: string;
  startAyah: number;
  endAyah: number;
};

const verifiedResources = verifiedResourceData as Record<
  TafsirLanguageId,
  Record<string, VerifiedTafsirVideo>
>;

export const TAFSIR_LANGUAGES: readonly TafsirLanguageOption[] = [
  {
    id: "en",
    label: "English",
    nativeLabel: "English",
    playlistUrl: "https://www.youtube.com/playlist?list=PLuxqtPtKYJfACFsrlRCzvWYycaoczMKGc",
  },
  {
    id: "ar",
    label: "Arabic",
    nativeLabel: "العربية",
    dir: "rtl",
    playlistUrl: "https://www.youtube.com/playlist?list=PLofjBfpgjcQzLuJiLyNTLzbAq9zYFr9FW",
  },
  {
    id: "asl",
    label: "Arabic Sign Language",
    nativeLabel: "لغة الإشارة العربية",
    dir: "rtl",
    playlistUrl: "https://www.youtube.com/playlist?list=PLofjBfpgjcQxcM8eMrsiNUFjip13cfCin",
  },
];

/**
 * Resolve the Ayah portions of a Juz from the existing audited Juz range.
 * This intentionally derives its Surah list instead of maintaining a second mapping.
 */
export function getJuzSurahSegments(
  juz: Pick<JuzRange, "startSurahId" | "startAyah" | "endSurahId" | "endAyah">,
): JuzSurahSegment[] {
  if (
    !Number.isInteger(juz.startSurahId)
    || !Number.isInteger(juz.endSurahId)
    || juz.startSurahId < 1
    || juz.endSurahId > SURAHS.length
    || juz.startSurahId > juz.endSurahId
  ) return [];

  return SURAHS
    .filter((surah) => surah.id >= juz.startSurahId && surah.id <= juz.endSurahId)
    .map((surah) => ({
      surahId: surah.id,
      name: surah.name,
      arabic: surah.arabic,
      startAyah: surah.id === juz.startSurahId ? juz.startAyah : 1,
      endAyah: surah.id === juz.endSurahId ? juz.endAyah : surah.verses,
    }))
    .filter((segment) => segment.startAyah >= 1 && segment.endAyah >= segment.startAyah);
}

export function getVerifiedTafsirVideo(
  language: TafsirLanguageId,
  surahId: number,
): VerifiedTafsirVideo | null {
  if (!Number.isInteger(surahId) || surahId < 1 || surahId > SURAHS.length) return null;
  return verifiedResources[language][String(surahId)] ?? null;
}

export function getTafsirPlaylistUrl(language: TafsirLanguageId): string {
  return TAFSIR_LANGUAGES.find((option) => option.id === language)!.playlistUrl;
}
