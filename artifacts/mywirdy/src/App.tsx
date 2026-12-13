import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  AudioLines,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Download,
  Gem,
  Headphones,
  Minus,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  User,
  Youtube,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import ReadingPlanOnboarding from "@/components/ReadingPlanOnboarding";
import {
  buildReadingSchedulePlan,
  calculateRemainingPagePlan,
  getReadingPlanDayNumber,
  getReadingPlanPortion,
  MAX_READING_PLAN_DAYS,
  SCHEDULE_OPTIONS,
  type DailyPortion,
} from "@/lib/reading-schedules";
import {
  getJuzSurahSegments,
  getVerifiedTafsirVideo,
  TAFSIR_LANGUAGES,
} from "@/lib/tafsir-resources";
import {
  applySalatReadingChange,
  buildYouTubeTimestampUrl,
  calculateMilestones,
  EMPTY_DATA,
  formatSecondsToTimestamp,
  getBaselineSalatPages,
  getCumulativeReadingPlanPagesLogged,
  getEntryPage,
  getJuzSchedule,
  getMushafPage,
  getMushafPageRange,
  getOverallProgress,
  getPlanDay,
  getPortionTargets,
  getReadingPlanPagesLogged,
  getStreaks,
  getSurah,
  isValidWirdyData,
  isValidYouTubeUrl,
  localDateString,
  newId,
  parseTimestampToSeconds,
  toggleJuzCompletion,
  PORTION_NAMES,
  SURAHS,
  TOTAL_AYAHS,
  TOTAL_MUSHAF_PAGES,
  type AudioBookmark,
  type ReadingPlanSelection,
  type ReadingEntry,
  type WirdyData,
} from "@/lib/wirdy-data";

const STORAGE_KEY = "mywirdy-v1";

type LoadResult = {
  data: WirdyData;
  error: string | null;
  needsOnboarding: boolean;
};

function readSavedData(): LoadResult {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      return { data: EMPTY_DATA, error: null, needsOnboarding: true };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isValidWirdyData(parsed)) {
      return {
        data: EMPTY_DATA,
        error: "Saved MyWirdy data has an unsupported format. Existing browser data was preserved.",
        needsOnboarding: false,
      };
    }
    return { data: parsed, error: null, needsOnboarding: false };
  } catch {
    return {
      data: EMPTY_DATA,
      error: "MyWirdy could not read saved browser data. Existing data was preserved.",
      needsOnboarding: false,
    };
  }
}

function formatCumulativePageRange(portion: DailyPortion): string {
  if (portion.isRemainingPlan) {
    if (portion.targetStartPage === null || portion.khatmNumber === null) {
      return "No pages scheduled";
    }
    const ranges: string[] = [];
    let remainingPages = portion.dailyPageTarget;
    let page = portion.targetStartPage;
    let khatm = portion.khatmNumber;
    const pageRange = (first: number, last: number) =>
      first === last ? `Page ${first}` : `Pages ${first}–${last}`;

    const firstCyclePages = Math.min(remainingPages, TOTAL_MUSHAF_PAGES - page + 1);
    ranges.push(`Khatm ${khatm}: ${pageRange(page, page + firstCyclePages - 1)}`);
    remainingPages -= firstCyclePages;
    khatm += 1;

    const fullCycles = Math.floor(remainingPages / TOTAL_MUSHAF_PAGES);
    if (fullCycles === 1) {
      ranges.push(`Khatm ${khatm}: all 604 pages`);
    } else if (fullCycles > 1) {
      ranges.push(`Khatms ${khatm}–${khatm + fullCycles - 1}: all 604 pages`);
    }
    remainingPages %= TOTAL_MUSHAF_PAGES;
    if (remainingPages > 0) {
      ranges.push(`Khatm ${khatm + fullCycles}: ${pageRange(1, remainingPages)}`);
    }
    return ranges.join(" · ");
  }
  if (portion.cumulativeStartPage === null || portion.cumulativeEndPage === null) {
    return "No pages scheduled";
  }

  const start = portion.cumulativeStartPage;
  const end = portion.cumulativeEndPage;
  const startKhatm = Math.floor((start - 1) / TOTAL_MUSHAF_PAGES) + 1;
  const endKhatm = Math.floor((end - 1) / TOTAL_MUSHAF_PAGES) + 1;
  const startPage = ((start - 1) % TOTAL_MUSHAF_PAGES) + 1;
  const endPage = ((end - 1) % TOTAL_MUSHAF_PAGES) + 1;
  const pageRange = (first: number, last: number) =>
    first === last ? `Page ${first}` : `Pages ${first}–${last}`;

  if (startKhatm === endKhatm) {
    return endKhatm > 1
      ? `Khatm ${startKhatm}: ${pageRange(startPage, endPage)}`
      : pageRange(startPage, endPage);
  }

  const ranges = [
    `Khatm ${startKhatm}: ${pageRange(startPage, TOTAL_MUSHAF_PAGES)}`,
  ];
  if (endKhatm - startKhatm > 1) {
    ranges.push(`Khatms ${startKhatm + 1}–${endKhatm - 1}: all 604 pages`);
  }
  ranges.push(`Khatm ${endKhatm}: ${pageRange(1, endPage)}`);
  return ranges.join(" · ");
}

function formatPortionPageDetails(portion: DailyPortion): string {
  const targetLabel = `Target pages: ${formatCumulativePageRange(portion)}`;
  if (
    portion.physicalStartPage === null
    || portion.physicalEndPage === null
    || portion.physicalPagesTouched === portion.dailyPageTarget
  ) return targetLabel;

  const physicalLabel = portion.physicalStartPage === portion.physicalEndPage
    ? `Physical page ${portion.physicalStartPage}`
    : `Physical pages ${portion.physicalStartPage}–${portion.physicalEndPage}`;
  return `${targetLabel} · ${physicalLabel} touched (${portion.physicalPagesTouched} pages)`
    + (portion.sharedBoundaryNote ? ` · ${portion.sharedBoundaryNote}` : "");
}

function formatDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatPlanDayDate(startDate: string | null | undefined, day: number): string | null {
  if (!startDate) return null;
  const [year, month, date] = startDate.split("-").map(Number);
  const result = new Date(year, month - 1, date);
  result.setDate(result.getDate() + day - 1);
  return result.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function useWirdyData() {
  const [loaded, setLoaded] = useState<LoadResult>(readSavedData);

  useEffect(() => {
    if (loaded.error || loaded.needsOnboarding) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(loaded.data));
    } catch {
      setLoaded((current) => ({
        ...current,
        error: "MyWirdy could not save to this browser. Check available storage and try again.",
      }));
    }
  }, [loaded]);

  const update = (change: (data: WirdyData) => WirdyData) => {
    setLoaded((current) => ({
      ...current,
      data: change(current.data),
      needsOnboarding: false,
    }));
  };

  const reset = () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
      setLoaded({ data: EMPTY_DATA, error: null, needsOnboarding: false });
    } catch {
      setLoaded((current) => ({
        ...current,
        error: "MyWirdy could not clear this browser's saved data.",
      }));
    }
  };

  const importData = (next: WirdyData) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setLoaded({ data: next, error: null, needsOnboarding: false });
      return true;
    } catch {
      setLoaded((current) => ({
        ...current,
        error: "MyWirdy could not import data into this browser.",
      }));
      return false;
    }
  };

  return {
    data: loaded.data,
    error: loaded.error,
    needsOnboarding: loaded.needsOnboarding,
    update,
    reset,
    importData,
  };
}

type SurahProgress = ReturnType<typeof getOverallProgress>["surahs"][number];
type ActiveModal =
  | null
  | "log"
  | "salat"
  | "audio"
  | "rewards"
  | "contemplate"
  | "tafsir"
  | "settings"
  | "profile";
type ScheduleChangeStep = "selecting" | "choosing" | "confirming-reset" | null;

function App() {
  const { data, error, needsOnboarding, update, reset, importData } = useWirdyData();

  const progress = useMemo(() => getOverallProgress(data.readingEntries), [data.readingEntries]);
  const juzSchedule = useMemo(() => getJuzSchedule(), []);
  const activityDates = useMemo(
    () =>
      Object.entries(data.portionChecks)
        .filter(([, checks]) => checks.some(Boolean))
        .map(([date]) => date),
    [data.portionChecks],
  );
  const streak = useMemo(
    () => getStreaks(data.readingEntries, activityDates),
    [data.readingEntries, activityDates],
  );
  const { milestones, gems } = useMemo(
    () => calculateMilestones(data.readingEntries),
    [data.readingEntries],
  );

  const sortedEntries = useMemo(
    () =>
      [...data.readingEntries].sort((a, b) => b.date.localeCompare(a.date)),
    [data.readingEntries],
  );
  const lastEntry = sortedEntries[0];

  const today = localDateString();
  const planDay = getPlanDay(data.goalStartDate);
  const readingPlanDay = data.readingPlan
    ? getReadingPlanDayNumber(data.readingPlan, today)
    : null;
  const schedulePortion = data.readingPlan && readingPlanDay !== null
    ? getReadingPlanPortion(data.readingPlan, readingPlanDay)
    : null;
  const schedulePhase = data.readingPlan
    ? today < data.readingPlan.startDate
      ? "upcoming"
      : readingPlanDay === null
        ? "complete"
        : "active"
    : null;
  const activeDayNumber = data.readingPlan
    ? readingPlanDay ?? 0
    : planDay ?? Math.min(30, progress.completedJuzs + 1);
  const suggestedJuz = juzSchedule[activeDayNumber - 1] ?? juzSchedule[0];

  const portionTargets = data.readingPlan
    ? schedulePortion?.salahAllocations ?? [0, 0, 0, 0, 0]
    : getPortionTargets(data.portionTargets, planDay);
  const todayChecks = data.portionChecks[today] ?? [false, false, false, false, false];
  const todayPortionPages = data.portionPages?.[today] ?? portionTargets;
  const todayTarget = portionTargets.reduce((sum, pages) => sum + pages, 0);
  const readingPlanPagesLogged = getReadingPlanPagesLogged(data);
  const readingPlanTotalPages = data.readingPlan
    ? data.readingPlan.remainingPages ?? TOTAL_MUSHAF_PAGES * data.readingPlan.completions
    : 0;
  const readingPlanExtraPages = Math.max(0, readingPlanPagesLogged - readingPlanTotalPages);
  const isRemainingPagePlan = data.readingPlan?.remainingPages !== undefined;
  const isMonthlyJuzSchedule = !data.readingPlan
    || (data.readingPlan.scheduleId === "monthly-juz" && !isRemainingPagePlan);
  const dailyTafsirJuzNumber = !data.readingPlan
    ? suggestedJuz.number
    : schedulePortion?.day
      ?? (schedulePhase === "upcoming" && data.readingPlan.scheduleId === "monthly-juz" && !isRemainingPagePlan
        ? 1
        : null);
  const isMultiKhatmPlan = data.readingPlan
    ? isRemainingPagePlan
      || readingPlanTotalPages > TOTAL_MUSHAF_PAGES
      || (data.readingPlan.startPage ?? 1) + readingPlanTotalPages - 1 > TOTAL_MUSHAF_PAGES
    : false;
  const salatSessionMaxPages = isMultiKhatmPlan
    ? Number.MAX_SAFE_INTEGER
    : TOTAL_MUSHAF_PAGES;

  const currentPage = lastEntry ? getEntryPage(lastEntry) : 0;
  const remainingTotalPages = Math.max(0, TOTAL_MUSHAF_PAGES - currentPage);
  const totalPagePercentage = (currentPage / TOTAL_MUSHAF_PAGES) * 100;
  const currentPhysicalCycleLabel = currentPage > 0
    ? `Current physical cycle: page ${currentPage} of ${TOTAL_MUSHAF_PAGES}`
    : `No reading position logged yet · ${TOTAL_MUSHAF_PAGES}-page physical cycle`;

  const salatPagesToday = todayChecks.reduce(
    (sum, checked, index) => sum + (checked ? (todayPortionPages[index] ?? portionTargets[index] ?? 0) : 0),
    0,
  );
  const lastEntryBeforeToday = sortedEntries.find((entry) => entry.date < today);
  const pageBeforeToday = lastEntryBeforeToday ? getEntryPage(lastEntryBeforeToday) : 0;
  const hasEntryToday = sortedEntries.some((entry) => entry.date === today);
  const netPagesAdvancedToday = hasEntryToday ? Math.max(0, currentPage - pageBeforeToday) : 0;
  const donePagesToday = Math.max(salatPagesToday, netPagesAdvancedToday);
  const pagesLeftToday = Math.max(0, todayTarget - donePagesToday);
  const extraPagesToday = Math.max(0, donePagesToday - todayTarget);
  const scheduleOption = data.readingPlan
    ? SCHEDULE_OPTIONS.find((option) => option.id === data.readingPlan?.scheduleId)
    : undefined;
  const suggestedTargetTitle = data.readingPlan
    ? isRemainingPagePlan
      ? `Remaining plan · ${readingPlanTotalPages.toLocaleString()} pages`
      : isMultiKhatmPlan
      ? `${data.readingPlan.completions} Khatms · ${readingPlanTotalPages.toLocaleString()} total pages`
      : schedulePortion?.title ?? scheduleOption?.name ?? "Reading schedule"
    : `Juz ${suggestedJuz.number}`;
  const suggestedTargetRange = (() => {
    if (!data.readingPlan) return suggestedJuz.rangeLabel;
    if (schedulePortion?.isRestDay) {
      return "Rest day · no pages scheduled; optional reading is welcome.";
    }
    if (isRemainingPagePlan && schedulePortion) {
      return `Page-based portion · ${schedulePortion.dailyPageTarget.toLocaleString()} suggested pages · ${formatPortionPageDetails(schedulePortion)}`;
    }
    if (schedulePortion) {
      return `Today's portion: Ayahs ${schedulePortion.rangeLabel} · ${schedulePortion.dailyPageTarget.toLocaleString()} suggested pages · ${formatPortionPageDetails(schedulePortion)}`;
    }
    return schedulePhase === "upcoming"
      ? `Begins ${formatDate(data.readingPlan.startDate)}`
      : "Scheduled completion reached";
  })();
  // UI State
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [selectedTafsirJuzNumber, setSelectedTafsirJuzNumber] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isWelcomeScreen, setIsWelcomeScreen] = useState(true);
  const [scheduleChangeStep, setScheduleChangeStep] = useState<ScheduleChangeStep>(null);
  const [pendingScheduleSelection, setPendingScheduleSelection] = useState<ReadingPlanSelection | null>(null);
  const [scheduleFlowNotice, setScheduleFlowNotice] = useState("");
  const [isPlanExpanded, setIsPlanExpanded] = useState(false);
  const [isOriginalScheduleExpanded, setIsOriginalScheduleExpanded] = useState(false);
  const [planWindowDay, setPlanWindowDay] = useState(1);
  const [planJumpValue, setPlanJumpValue] = useState("");
  const schedulePlanForInline = useMemo(
    () => isPlanExpanded && data.readingPlan
      ? buildReadingSchedulePlan(data.readingPlan)
      : null,
    [isPlanExpanded, data.readingPlan],
  );
  const originalSchedulePlanForReference = useMemo(() => {
    const plan = data.readingPlan;
    if (!plan || plan.remainingPages === undefined || plan.scheduleId === "custom") return null;
    return buildReadingSchedulePlan({
      scheduleId: plan.scheduleId,
      scheduleType: plan.scheduleType,
      startDate: plan.startDate,
      durationDays: plan.durationDays,
      completions: plan.completions,
    });
  }, [data.readingPlan]);
  const planTotalDays = data.readingPlan?.durationDays ?? juzSchedule.length;
  const planWindowSize = 12;
  const planIdentity = data.readingPlan
    ? [
        data.readingPlan.scheduleId,
        data.readingPlan.scheduleType,
        data.readingPlan.startDate,
        data.readingPlan.durationDays,
        data.readingPlan.completions,
        data.readingPlan.remainingPages ?? "",
        data.readingPlan.startPage ?? "",
        data.readingPlan.segmentId ?? "",
      ].join("|")
    : `legacy|${data.goalStartDate ?? ""}`;
  useEffect(() => {
    const preferredDay = readingPlanDay
      ?? (schedulePhase === "complete" ? planTotalDays : activeDayNumber);
    const day = Math.max(1, Math.min(preferredDay, planTotalDays));
    setPlanWindowDay(day);
    setPlanJumpValue(String(day));
  }, [planIdentity, readingPlanDay, schedulePhase, planTotalDays, activeDayNumber]);
  useEffect(() => {
    setIsOriginalScheduleExpanded(false);
  }, [planIdentity]);
  const visiblePlanStartDay = Math.min(planWindowDay, Math.max(1, planTotalDays));
  const planStartDate = data.readingPlan?.startDate ?? data.goalStartDate;
  const visiblePlanPortions = schedulePlanForInline?.portions.slice(
    visiblePlanStartDay - 1,
    visiblePlanStartDay - 1 + planWindowSize,
  ) ?? [];

  // Log Progress modal state
  const [logSurahId, setLogSurahId] = useState("1");
  const [logAyah, setLogAyah] = useState("1");
  const [logPage, setLogPage] = useState("");
  const [logDate, setLogDate] = useState(today);
  const [logNotes, setLogNotes] = useState("");
  const [logError, setLogError] = useState("");

  // Daily Salah page-entry modal state
  const [activeSalatIndex, setActiveSalatIndex] = useState<number | null>(null);
  const [salatPagesInput, setSalatPagesInput] = useState("0");
  const [salatLogError, setSalatLogError] = useState("");

  // Audio Progress modal state
  const [audioType, setAudioType] = useState<"youtube" | "audio">("youtube");
  const [audioSource, setAudioSource] = useState("");
  const [audioReciter, setAudioReciter] = useState("");
  const [audioSurahId, setAudioSurahId] = useState("1");
  const [audioAyah, setAudioAyah] = useState("");
  const [audioTimestamp, setAudioTimestamp] = useState("");
  const [audioNotes, setAudioNotes] = useState("");
  const [audioError, setAudioError] = useState("");
  const selectedTafsirJuz = selectedTafsirJuzNumber === null
    ? null
    : juzSchedule[selectedTafsirJuzNumber - 1] ?? null;
  const selectedTafsirSegments = useMemo(
    () => selectedTafsirJuz ? getJuzSurahSegments(selectedTafsirJuz) : [],
    [selectedTafsirJuz],
  );

  // Settings modal state
  const [goalStartInput, setGoalStartInput] = useState(data.goalStartDate ?? "");
  const [targetInputs, setTargetInputs] = useState(data.portionTargets.map(String));
  const [settingsNotice, setSettingsNotice] = useState("");
  const pendingScheduleOption = pendingScheduleSelection
    ? SCHEDULE_OPTIONS.find((option) => option.id === pendingScheduleSelection.scheduleId)
    : undefined;
  const pendingPlanInputsValid = Boolean(
    pendingScheduleSelection
    && Number.isSafeInteger(pendingScheduleSelection.durationDays)
    && pendingScheduleSelection.durationDays >= 1
    && pendingScheduleSelection.durationDays <= MAX_READING_PLAN_DAYS
    && Number.isSafeInteger(pendingScheduleSelection.completions)
    && pendingScheduleSelection.completions >= 1
    && Number.isSafeInteger(TOTAL_MUSHAF_PAGES * pendingScheduleSelection.completions)
    && Number.isSafeInteger(
      TOTAL_MUSHAF_PAGES
      * pendingScheduleSelection.completions
      * pendingScheduleSelection.durationDays,
    ),
  );
  const pendingPlanTargetPages = pendingPlanInputsValid && pendingScheduleSelection
    ? TOTAL_MUSHAF_PAGES * pendingScheduleSelection.completions
    : 0;
  const pendingRemainingPlanPreview = pendingPlanInputsValid
    ? calculateRemainingPagePlan(
        pendingPlanTargetPages,
        getCumulativeReadingPlanPagesLogged(data),
        currentPage,
      )
    : null;

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const openLogModal = (surah?: SurahProgress) => {
    setLogError("");
    let initialSurahId = 1;
    let initialAyah = 1;
    if (surah) {
      initialSurahId = surah.id;
      initialAyah = Math.min(surah.verses, Math.max(1, surah.completed || 1));
    } else if (lastEntry) {
      initialSurahId = lastEntry.surahId;
      initialAyah = lastEntry.ayah;
    }
    setLogSurahId(String(initialSurahId));
    setLogAyah(String(initialAyah));
    setLogPage(String(getMushafPage(initialSurahId, initialAyah)));
    setLogDate(today);
    setLogNotes("");
    setActiveModal("log");
  };

  const openSalatLog = (index: number) => {
    setActiveSalatIndex(index);
    setSalatPagesInput(
      todayChecks[index]
        ? String(todayPortionPages[index] ?? portionTargets[index] ?? 0)
        : "0",
    );
    setSalatLogError("");
    setActiveModal("salat");
  };

  const handleSaveSalatLog = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSalatLogError("");
    if (activeSalatIndex === null) return;

    const pages = Number(salatPagesInput);
    if (
      salatPagesInput.trim() === ""
      || !Number.isSafeInteger(pages)
      || pages < 0
      || pages > salatSessionMaxPages
    ) {
      setSalatLogError(`Enter a whole number from 0 to ${salatSessionMaxPages.toLocaleString()}.`);
      return;
    }

    const wasLogged = Boolean(todayChecks[activeSalatIndex]);
    if (pages === 0) {
      const result = applySalatReadingChange(
        data,
        today,
        activeSalatIndex,
        false,
        0,
        portionTargets,
      );
      const savedPages = [
        ...(result.nextData.portionPages?.[today] ?? portionTargets),
      ];
      savedPages[activeSalatIndex] = 0;
      update(() => ({
        ...result.nextData,
        portionPages: {
          ...(result.nextData.portionPages ?? {}),
          [today]: savedPages,
        },
      }));
      setToastMessage(
        `${PORTION_NAMES[activeSalatIndex]} saved as 0 pages · ${
          result.resultingPage > 0
            ? `Position now Page ${result.resultingPage}.`
            : "No reading position remains."
        }`,
      );
      setActiveModal(null);
      return;
    }

    const result = applySalatReadingChange(
      data,
      today,
      activeSalatIndex,
      true,
      pages,
      portionTargets,
    );
    if (result.actualPages === 0) {
      setSalatLogError("No pages remain to log; your reading position is already at page 604.");
      return;
    }

    update(() => result.nextData);
    const range = getMushafPageRange(result.resultingPage);
    const endSurah = getSurah(range.endSurahId);
    const action = wasLogged ? "updated" : "logged";
    setToastMessage(
      `${PORTION_NAMES[activeSalatIndex]} ${action} (${result.actualPages} ${result.actualPages === 1 ? "page" : "pages"}) · Now at ${endSurah.name} ${range.endAyah} (Page ${result.resultingPage}).`,
    );
    setActiveModal(null);
  };

  const handleSaveReading = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLogError("");
    const surah = getSurah(Number(logSurahId));
    const ayahVal = Number(logAyah);
    const pageVal = logPage.trim() ? Number(logPage) : null;

    if (!Number.isInteger(ayahVal) || ayahVal < 1 || ayahVal > surah.verses) {
      setLogError(`Choose an Ayah between 1 and ${surah.verses} for ${surah.name}.`);
      return;
    }
    if (pageVal !== null && (!Number.isInteger(pageVal) || pageVal < 1 || pageVal > TOTAL_MUSHAF_PAGES)) {
      setLogError("Madinah Mushaf page must be between 1 and 604.");
      return;
    }

    const resolvedPage = pageVal ?? getMushafPage(surah.id, ayahVal);

    const entry: ReadingEntry = {
      id: newId(),
      surahId: surah.id,
      ayah: ayahVal,
      page: resolvedPage,
      date: logDate,
      notes: logNotes.trim(),
    };

    const beforeEarned = calculateMilestones(data.readingEntries).milestones.filter((m) => m.earned).length;
    const nextEntries = [entry, ...data.readingEntries];
    const afterEarned = calculateMilestones(nextEntries).milestones.filter((m) => m.earned).length;

    update((current) => ({ ...current, readingEntries: nextEntries }));
    setActiveModal(null);
    setToastMessage(
      afterEarned > beforeEarned
        ? `Saved ${surah.name} ${ayahVal} (Page ${resolvedPage}) — you unlocked a new Gem milestone.`
        : `Saved ${surah.name} ${ayahVal} · Page ${resolvedPage}.`,
    );
  };

  const toggleJuz = (juz: (typeof juzSchedule)[number]) => {
    const result = toggleJuzCompletion(data, juz, today);
    update(() => result.nextData);
    if (!result.completed) {
      setToastMessage(`Juz ${juz.number} unticked · Position now Page ${result.resultingPage}.`);
    } else if (result.moved) {
      const endSurah = getSurah(juz.endSurahId);
      setToastMessage(`Juz ${juz.number} complete · Now at ${endSurah.name} ${juz.endAyah} (Page ${result.resultingPage}).`);
    } else {
      setToastMessage(`Juz ${juz.number} ticked · You were already past it (Page ${result.resultingPage}).`);
    }
  };

  const openTafsirForJuz = (juzNumber: number) => {
    if (!Number.isInteger(juzNumber) || juzNumber < 1 || juzNumber > juzSchedule.length) return;
    setSelectedTafsirJuzNumber(juzNumber);
    setActiveModal("tafsir");
  };

  const handleLogSuggestedJuz = () => {
    const endSurah = getSurah(suggestedJuz.endSurahId);
    const endPage = getMushafPage(suggestedJuz.endSurahId, suggestedJuz.endAyah);
    const entry: ReadingEntry = {
      id: newId(),
      surahId: suggestedJuz.endSurahId,
      ayah: suggestedJuz.endAyah,
      page: endPage,
      date: today,
      notes: `Completed Juz ${suggestedJuz.number}`,
    };
    update((current) => ({ ...current, readingEntries: [entry, ...current.readingEntries] }));
    setActiveModal(null);
    setToastMessage(`Logged Juz ${suggestedJuz.number} (${endSurah.name} ${suggestedJuz.endAyah} · Page ${endPage}).`);
  };

  const handleSaveAudio = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setAudioError("");
    const surah = getSurah(Number(audioSurahId));
    const trimmedSource = audioSource.trim();
    if (!trimmedSource) {
      setAudioError(audioType === "youtube" ? "Enter a YouTube URL." : "Enter an audio source or file name.");
      return;
    }
    if (audioType === "youtube" && !isValidYouTubeUrl(trimmedSource)) {
      setAudioError("Enter a valid YouTube link (youtube.com or youtu.be).");
      return;
    }
    const parsedSeconds = audioTimestamp.trim() ? parseTimestampToSeconds(audioTimestamp) : 0;
    if (parsedSeconds === null) {
      setAudioError("Enter timestamp as MM:SS or HH:MM:SS (for example 14:25 or 01:10:00).");
      return;
    }
    const ayahVal = audioAyah.trim() ? Number(audioAyah) : null;
    if (ayahVal !== null && (!Number.isInteger(ayahVal) || ayahVal < 1 || ayahVal > surah.verses)) {
      setAudioError(`Choose an Ayah between 1 and ${surah.verses}.`);
      return;
    }

    const bookmark: AudioBookmark = {
      id: newId(),
      type: audioType,
      source: trimmedSource,
      reciter: audioReciter.trim(),
      surahId: surah.id,
      ayah: ayahVal,
      seconds: parsedSeconds,
      notes: audioNotes.trim(),
    };
    update((current) => ({
      ...current,
      audioBookmarks: [bookmark, ...current.audioBookmarks],
    }));
    setAudioSource("");
    setAudioReciter("");
    setAudioAyah("");
    setAudioTimestamp("");
    setAudioNotes("");
    setToastMessage("Audio bookmark saved independently from your Mushaf position.");
  };

  const handleSaveSettings = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nums = targetInputs.map(Number);
    if (
      nums.length !== PORTION_NAMES.length
      || nums.some((n) => !Number.isInteger(n) || n < 0 || n > 99)
      || nums.reduce((a, b) => a + b, 0) === 0
    ) {
      setSettingsNotice("Enter page targets from 0 to 99, with at least 1 page per day.");
      return;
    }
    update((current) => ({
      ...current,
      goalStartDate: goalStartInput || null,
      portionTargets: nums,
    }));
    setSettingsNotice("Reading schedule saved.");
  };

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `mywirdy-backup-${localDateString()}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setSettingsNotice("Backup JSON downloaded.");
  };

  const importBackup = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isValidWirdyData(parsed)) throw new Error("Not a valid MyWirdy backup file.");
      if (!window.confirm("Restore this backup and replace your current browser data?")) return;
      const ok = importData(parsed);
      setSettingsNotice(ok ? "Backup restored." : "Could not save restored data.");
      if (ok) {
        setGoalStartInput(parsed.goalStartDate ?? "");
        setTargetInputs(parsed.portionTargets.map(String));
      }
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : "Could not read backup file.");
    } finally {
      event.target.value = "";
    }
  };

  const clearAllData = () => {
    if (!window.confirm("Clear all saved MyWirdy progress, audio bookmarks, and settings from this browser?")) return;
    reset();
    setGoalStartInput("");
    setTargetInputs(["4", "4", "4", "4", "4"]);
    setSettingsNotice("Browser data cleared.");
  };

  const openSettings = () => {
    setGoalStartInput(data.goalStartDate ?? "");
    setTargetInputs(data.portionTargets.map(String));
    setSettingsNotice("");
    setActiveModal("settings");
  };

  const openScheduleSelection = () => {
    setPendingScheduleSelection(null);
    setScheduleFlowNotice("");
    setActiveModal(null);
    setScheduleChangeStep("selecting");
  };

  const handleKeepHistoryAndRecalculate = () => {
    const selection = pendingScheduleSelection;
    if (!selection || !pendingPlanInputsValid || !pendingRemainingPlanPreview) {
      setScheduleFlowNotice("Choose a valid schedule duration and Khatm count.");
      return;
    }
    if (pendingRemainingPlanPreview.remainingPages === 0) {
      setScheduleFlowNotice(
        "This plan is already complete at your current position. No plan was changed. Choose “Start from scratch” if you want to begin this schedule again.",
      );
      return;
    }

    const remainingSelection: ReadingPlanSelection = {
      ...selection,
      remainingPages: pendingRemainingPlanPreview.remainingPages,
      startPage: pendingRemainingPlanPreview.startPage,
      completedPagesBeforePlan: pendingRemainingPlanPreview.completedPages,
      segmentId: newId(),
      baselineSalatPages: getBaselineSalatPages(data.readingEntries),
    };
    update((current) => ({ ...current, readingPlan: remainingSelection }));
    setScheduleChangeStep(null);
    setPendingScheduleSelection(null);
    setScheduleFlowNotice("");
    setToastMessage(
      `Saved ${pendingRemainingPlanPreview.remainingPages.toLocaleString()} remaining pages over ${selection.durationDays} days, starting at physical page ${pendingRemainingPlanPreview.startPage}. Existing reading records and bookmarks were kept.`,
    );
  };

  const handleStartFreshWithSelectedPlan = () => {
    if (!pendingScheduleSelection) return;
    const freshData: WirdyData = {
      ...EMPTY_DATA,
      goalStartDate: pendingScheduleSelection.startDate,
      portionTargets: [...EMPTY_DATA.portionTargets],
      readingPlan: pendingScheduleSelection,
    };
    if (!importData(freshData)) {
      setScheduleFlowNotice("MyWirdy could not save the new plan. Your existing data was not cleared.");
      return;
    }
    setGoalStartInput(pendingScheduleSelection.startDate);
    setTargetInputs(freshData.portionTargets.map(String));
    setScheduleChangeStep(null);
    setPendingScheduleSelection(null);
    setScheduleFlowNotice("");
    setToastMessage("Started the selected schedule from scratch. Previous MyWirdy data was cleared from this browser.");
  };

  const closeScheduleChangeFlow = () => {
    setScheduleChangeStep(null);
    setPendingScheduleSelection(null);
    setScheduleFlowNotice("");
  };
  const handleGoToWelcomeScreen = () => {
    closeScheduleChangeFlow();
    setIsWelcomeScreen(true);
  };

  const initialScheduleSelection: ReadingPlanSelection = data.readingPlan
    ? {
        scheduleId: data.readingPlan.scheduleId,
        scheduleType: data.readingPlan.scheduleType,
        startDate: today,
        durationDays: data.readingPlan.durationDays,
        completions: data.readingPlan.completions,
      }
    : {
        scheduleId: "29-day-surah",
        scheduleType: "surah-grouped",
        startDate: today,
        durationDays: SCHEDULE_OPTIONS.find((option) => option.id === "29-day-surah")?.defaultDurationDays ?? 29,
        completions: 1,
      };
  const returningScheduleSelection = data.readingPlan
    ? {
        scheduleId: data.readingPlan.scheduleId,
        scheduleType: data.readingPlan.scheduleType,
        startDate: data.readingPlan.startDate,
        durationDays: data.readingPlan.durationDays,
        completions: data.readingPlan.completions,
      }
    : undefined;
  const returningResumeSummary = {
    surahAyah: lastEntry ? `${getSurah(lastEntry.surahId).name} ${lastEntry.ayah}` : undefined,
    physicalPage: lastEntry && currentPage > 0 ? currentPage : undefined,
    scheduleName: data.readingPlan ? scheduleOption?.name : undefined,
  };
  const handleReturningScheduleSelection = (selection: ReadingPlanSelection) => {
    const currentPlan = data.readingPlan;
    if (
      currentPlan
      && currentPlan.scheduleId === selection.scheduleId
      && currentPlan.scheduleType === selection.scheduleType
      && currentPlan.startDate === selection.startDate
      && currentPlan.durationDays === selection.durationDays
      && currentPlan.completions === selection.completions
    ) {
      setIsWelcomeScreen(false);
      return;
    }
    setPendingScheduleSelection(selection);
    setScheduleFlowNotice("");
    setIsWelcomeScreen(false);
    setScheduleChangeStep("choosing");
  };

  const visibleSurahs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return progress.surahs;
    return progress.surahs.filter((s) =>
      `${s.id} ${s.name} ${s.arabic} ${s.translation}`.toLowerCase().includes(q),
    );
  }, [progress.surahs, search]);

  const progressDisplayPercent = isMultiKhatmPlan
    ? `${totalPagePercentage.toFixed(1)}%`
    : totalPagePercentage === 0
      ? "0%"
      : totalPagePercentage < 1
        ? `${totalPagePercentage.toFixed(1)}%`
        : `${Math.round(totalPagePercentage)}%`;

  const selectedLogSurah = getSurah(Number(logSurahId));
  const parsedLogAyah = Number(logAyah);
  const calculatedLogPage =
    Number.isInteger(parsedLogAyah) && parsedLogAyah >= 1 && parsedLogAyah <= selectedLogSurah.verses
      ? getMushafPage(selectedLogSurah.id, parsedLogAyah)
      : selectedLogSurah.pageStart;
  const activeLogPage =
    logPage.trim() && Number.isInteger(Number(logPage)) && Number(logPage) >= 1 && Number(logPage) <= TOTAL_MUSHAF_PAGES
      ? Number(logPage)
      : calculatedLogPage;
  const activeLogPageRange = getMushafPageRange(activeLogPage);
  const activeLogPageRangeLabel =
    activeLogPageRange.startSurahId === activeLogPageRange.endSurahId
      ? `${getSurah(activeLogPageRange.startSurahId).name} ${activeLogPageRange.startAyah}–${activeLogPageRange.endAyah}`
      : `${getSurah(activeLogPageRange.startSurahId).name} ${activeLogPageRange.startAyah} – ${getSurah(activeLogPageRange.endSurahId).name} ${activeLogPageRange.endAyah}`;
  const selectedAudioSurah = getSurah(Number(audioSurahId));

  if (needsOnboarding) {
    return (
      <ReadingPlanOnboarding
        onComplete={(readingPlan: ReadingPlanSelection) => {
          setIsWelcomeScreen(false);
          update((current) => ({ ...current, readingPlan }))
        }}
      />
    );
  }

  if (scheduleChangeStep === "selecting") {
    return (
      <ReadingPlanOnboarding
        changeMode
        initialSelection={pendingScheduleSelection ?? initialScheduleSelection}
        onCancel={closeScheduleChangeFlow}
        onComplete={(selection) => {
          setPendingScheduleSelection(selection);
          setScheduleFlowNotice("");
          setScheduleChangeStep("choosing");
        }}
      />
    );
  }

  if (isWelcomeScreen) {
    return (
      <ReadingPlanOnboarding
        returningUser
        initialSelection={returningScheduleSelection}
        resumeSummary={returningResumeSummary}
        onResume={() => setIsWelcomeScreen(false)}
        onComplete={handleReturningScheduleSelection}
      />
    );
  }

  return (
    <div className="journal-app">
      <a className="skip-link" href="#dashboard-main">Skip to main content</a>
      {/* Slim Horizontal Header */}
      <header className="journal-header">
        <div className="journal-container header-row">
          <button
            type="button"
            className="brand-lockup brand-home-button"
            onClick={handleGoToWelcomeScreen}
            aria-label="Go to Choose Your Path"
            title="Go to home screen"
            data-testid="button-home"
          >
            <span className="brand-square" aria-hidden="true">
              <BookOpen size={20} strokeWidth={2} />
            </span>
            <span className="brand-names">
              <span className="brand-title">MyWirdy</span>
              <span className="brand-tagline">PERSONAL QURAN JOURNAL</span>
            </span>
          </button>

          <div className="header-actions">
            <button
              type="button"
              className="icon-square-btn"
              onClick={openSettings}
              aria-label="Open settings and backup"
              data-testid="button-open-settings"
            >
              <Settings size={18} strokeWidth={1.8} />
            </button>
            <button
              type="button"
              className="icon-square-btn"
              onClick={() => setActiveModal("profile")}
              aria-label="Open reading summary"
              data-testid="button-open-profile"
            >
              <User size={18} strokeWidth={1.8} />
            </button>
          </div>
        </div>
      </header>
      <main className="journal-container dashboard-main" id="dashboard-main">
        {error && (
          <div className="notice-strip notice-warn" role="alert">
            <span>{error}</span>
          </div>
        )}

        {toastMessage && (
          <div className="notice-strip notice-soft" role="status" aria-live="polite" data-testid="status-toast">
            <span>{toastMessage}</span>
            <button type="button" className="notice-dismiss" onClick={() => setToastMessage(null)}>
              Close
            </button>
          </div>
        )}

        {/* FIRST ROW: THREE EQUAL STATISTICS CARDS */}
        <section className="row-stats" aria-label="Quran progress summary">
          {/* Card 1: Total Quran Progress */}
          <article className="j-card stat-card">
            <p className="card-label">
              {isMultiKhatmPlan ? "CURRENT MUSHAF CYCLE" : "TOTAL QURAN PROGRESS"}
            </p>
            <div className="stat-big-number" data-testid="text-total-progress">
              {progressDisplayPercent}
            </div>
            <div
              className="thin-track"
              role="progressbar"
              aria-label={isMultiKhatmPlan ? "Current Mushaf cycle progress" : "Total Quran progress"}
              aria-valuenow={isMultiKhatmPlan
                ? Number(totalPagePercentage.toFixed(1))
                : Math.round(totalPagePercentage)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span className="thin-fill" style={{ width: `${totalPagePercentage}%` }} />
            </div>
            <p className="stat-foot" data-testid="text-page-of-604">
              {isMultiKhatmPlan
                ? `Current cycle: Page ${currentPage} of ${TOTAL_MUSHAF_PAGES}`
                : `Page ${currentPage} of ${TOTAL_MUSHAF_PAGES}`}
            </p>
          </article>

          {/* Card 2: Current Location */}
          <article className="j-card stat-card">
            <div className="card-label-row">
              <p className="card-label">CURRENT LOCATION</p>
              <span className="live-indicator">
                <i aria-hidden="true" />
                LIVE POSITION
              </span>
            </div>
            {lastEntry ? (
              <>
                <h2 className="location-serif" data-testid="text-current-location">
                  {getSurah(lastEntry.surahId).name} {lastEntry.ayah}
                </h2>
                <p className="stat-foot" data-testid="text-current-page">
                  {isMultiKhatmPlan
                    ? `Physical Mushaf page ${currentPage} of ${TOTAL_MUSHAF_PAGES}`
                    : `Page ${currentPage}`}
                </p>
              </>
            ) : (
              <>
                <h2 className="location-serif location-empty" data-testid="text-current-location">
                  No position logged
                </h2>
                <p className="stat-foot" data-testid="text-current-page">
                  {isMultiKhatmPlan
                    ? `Physical Mushaf page 0 of ${TOTAL_MUSHAF_PAGES}`
                    : "Page 0"}
                </p>
              </>
            )}
          </article>

          {/* Card 3: Remaining Tally */}
          <article className="j-card stat-card">
            <p className="card-label">
              {isMultiKhatmPlan ? "CURRENT CYCLE REMAINING" : "REMAINING TALLY"}
            </p>
            <div className="tally-row">
              <span className="stat-big-number" data-testid="text-remaining-pages">
                {remainingTotalPages}
              </span>
              <span className="tally-sub">
                {isMultiKhatmPlan ? "PAGES LEFT IN CYCLE" : "PAGES LEFT TOTAL"}
              </span>
            </div>
            <div className="pill-action-row">
              <button
                type="button"
                className="pill-btn pill-secondary"
                onClick={() => setActiveModal("rewards")}
                data-testid="button-rewards"
              >
                Rewards
              </button>
              <button
                type="button"
                className="pill-btn pill-soft-orange"
                onClick={() => setActiveModal("rewards")}
                data-testid="button-earn-gems"
              >
                <Gem size={14} strokeWidth={2} aria-hidden="true" />
                <span>{gems > 0 ? `${gems} Gems` : "Earn Gems"}</span>
              </button>
            </div>
          </article>
        </section>

        {/* SECOND ROW: DAILY SALAT READING LOG & SUGGESTED READING TARGET */}
        <section className="row-middle" aria-label="Daily reading schedule">
          {/* Left Card: Daily Salat Reading Log */}
          <article className="j-card salat-card">
            <div className="card-label-row">
              <p className="card-label">DAILY SALAT READING LOG</p>
              <span className="salat-sync-note">
                {todayTarget.toLocaleString()} PGS {data.readingPlan ? "SUGGESTED TODAY" : "DAILY TARGET"}
              </span>
            </div>
            <div className="salat-columns" role="group" aria-label="Daily Salat reading pages">
              {PORTION_NAMES.map((name, index) => {
                const isDone = Boolean(todayChecks[index]);
                const targetPgs = portionTargets[index];
                const pagesCount = todayPortionPages[index] ?? targetPgs;
                const isRestDay = Boolean(schedulePortion?.isRestDay);
                const hasZeroTarget = !isDone && targetPgs === 0 && !isRestDay;
                const slug = name.toLowerCase();
                return (
                  <div className="salat-col" key={name}>
                    <span className="salat-name">{name.toUpperCase()}</span>
                    <button
                      type="button"
                      className={`salat-plus-btn${isDone ? " is-done" : ""}`}
                      onClick={() => openSalatLog(index)}
                      aria-haspopup="dialog"
                      aria-label={`${isDone ? "Edit" : "Log"} ${name} reading`}
                      data-testid={`button-salat-${slug}`}
                    >
                      {isDone ? <Check size={18} strokeWidth={2.2} /> : <Plus size={18} strokeWidth={2} />}
                    </button>
                    <span
                      className={`salat-pgs-count${isRestDay ? " is-rest-day" : isDone ? " is-done" : ""}`}
                    >
                      {isRestDay
                        ? isDone
                          ? `${pagesCount} PGS READ`
                          : "REST DAY"
                        : isDone
                          ? targetPgs === 0
                            ? `${pagesCount} PGS READ`
                            : `${pagesCount}/${targetPgs} PGS`
                          : hasZeroTarget
                            ? "NO TARGET"
                            : `${targetPgs} PGS`}
                    </span>
                  </div>
                );
              })}
            </div>
          </article>

          {/* Right Card: Suggested Reading Target */}
          <article className="j-card target-card">
            <div className="target-top-row">
              <span className="day-orange-pill">
                {data.readingPlan
                  ? readingPlanDay !== null
                    ? `DAY ${readingPlanDay}`
                    : schedulePhase === "upcoming"
                      ? "STARTING SOON"
                      : "PLAN COMPLETE"
                  : `DAY ${activeDayNumber}`}
              </span>
              <span className="card-label">SUGGESTED TARGET</span>
            </div>

            <div className="target-body">
              <h2 className="target-serif" data-testid="text-suggested-target">
                {suggestedTargetTitle}
              </h2>
              <p className="target-range">
                {suggestedTargetRange}
              </p>
              {data.readingPlan && (
                <p className="target-range" data-testid="text-reading-plan-progress">
                  {isRemainingPagePlan ? "New-plan progress" : "Cumulative plan progress"}: {readingPlanPagesLogged.toLocaleString()} / {readingPlanTotalPages.toLocaleString()} pages logged through Salah
                  {readingPlanExtraPages > 0
                    ? ` · ${readingPlanExtraPages.toLocaleString()} extra beyond plan`
                    : ""}
                </p>
              )}
              {data.readingPlan && (
                <p className="target-range" data-testid="text-current-cycle-page">
                  {currentPhysicalCycleLabel}
                </p>
              )}
            </div>

            <div className="target-footer">
              {isMonthlyJuzSchedule && dailyTafsirJuzNumber !== null ? (
                <button
                  type="button"
                  className="pill-btn pill-soft-orange"
                  onClick={() => openTafsirForJuz(dailyTafsirJuzNumber)}
                  aria-haspopup="dialog"
                  aria-label={`Contemplate Juz ${dailyTafsirJuzNumber}`}
                  data-testid="button-contemplate-juz"
                >
                  Contemplate this Juz
                </button>
              ) : (
                <button
                  type="button"
                  className="pill-btn pill-soft-orange"
                  onClick={() => setActiveModal("contemplate")}
                  aria-haspopup="dialog"
                  data-testid="button-todays-portion"
                >
                  {data.readingPlan && data.readingPlan.scheduleId !== "monthly-juz"
                    ? "Today's Portion"
                    : "Contemplate Juz"}
                </button>
              )}

              <div className="target-footer-right">
                <span className="cycle-label">
                  {scheduleOption?.name ?? "30-Day Juz Schedule"}
                </span>
                <button
                  type="button"
                  className="text-chevron-btn"
                  onClick={() => {
                    const currentDay = readingPlanDay
                      ?? (schedulePhase === "complete" ? planTotalDays : activeDayNumber);
                    setPlanWindowDay(Math.max(1, Math.min(currentDay, planTotalDays)));
                    setPlanJumpValue(String(Math.max(1, Math.min(currentDay, planTotalDays))));
                    setIsPlanExpanded((expanded) => !expanded);
                  }}
                  aria-expanded={isPlanExpanded}
                  aria-controls="reading-plan-inline"
                  data-testid="button-view-full-plan"
                >
                  <span>{isPlanExpanded ? "Hide Full Plan" : "View Full Plan"}</span>
                  <ChevronDown className={isPlanExpanded ? "is-rotated" : ""} size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
          </article>
        </section>

        <section
          id="reading-plan-inline"
          className="inline-plan-panel"
          aria-labelledby="inline-plan-title"
          hidden={!isPlanExpanded}
          data-testid="section-inline-reading-plan"
        >
          <div className="inline-plan-heading">
            <div>
              <p className="card-label">YOUR READING path</p>
              <h2 id="inline-plan-title">{data.readingPlan ? scheduleOption?.name ?? "Reading Plan" : "30-Day Reading Plan"}</h2>
              <p className="inline-plan-summary">
                {data.readingPlan
                  ? isRemainingPagePlan
                    ? `${planTotalDays.toLocaleString()} days · ${readingPlanTotalPages.toLocaleString()} remaining pages · New-plan progress ${readingPlanPagesLogged.toLocaleString()} / ${readingPlanTotalPages.toLocaleString()} · Begins at physical page ${data.readingPlan.startPage}; ${data.readingPlan.completedPagesBeforePlan?.toLocaleString()} pages already read · ${currentPhysicalCycleLabel}`
                    : `${planTotalDays.toLocaleString()} days · ${data.readingPlan.completions} ${data.readingPlan.completions === 1 ? "Khatm" : "Khatms"} · ${readingPlanTotalPages.toLocaleString()} total pages · Cumulative plan progress ${readingPlanPagesLogged.toLocaleString()} / ${readingPlanTotalPages.toLocaleString()} · ${currentPhysicalCycleLabel}`
                  : "A steady daily pace through all 30 Juz, with progress based on your logged reading and saved Juz checks."}
              </p>
            </div>
            <span className="inline-plan-count">{planTotalDays.toLocaleString()} days</span>
          </div>

          {originalSchedulePlanForReference && (
            <section className="original-schedule-reference" aria-labelledby="original-schedule-reference-title">
              <button
                type="button"
                className="original-schedule-reference-toggle"
                aria-expanded={isOriginalScheduleExpanded}
                aria-controls="original-schedule-reference-content"
                onClick={() => setIsOriginalScheduleExpanded((expanded) => !expanded)}
                data-testid="button-toggle-original-schedule"
              >
                <span className="original-schedule-reference-copy">
                  <strong id="original-schedule-reference-title">Original schedule outline</strong>
                  <span>{scheduleOption?.name ?? originalSchedulePlanForReference.name} · Reference only</span>
                </span>
                <ChevronDown size={16} aria-hidden="true" />
              </button>
              <div
                className="original-schedule-reference-content"
                id="original-schedule-reference-content"
                hidden={!isOriginalScheduleExpanded}
              >
                <p className="original-schedule-reference-note">
                  These are the original Surah or Juz groupings. Your active daily targets above are recalculated from the remaining pages and do not follow these groupings.
                </p>
                <div
                  className="original-schedule-reference-list"
                  role="list"
                  tabIndex={0}
                  aria-label={`${originalSchedulePlanForReference.name} original day-by-day groupings`}
                  data-testid="list-original-schedule-reference"
                >
                  {originalSchedulePlanForReference.portions.map((portion) => (
                    <div
                      className="original-schedule-reference-row"
                      role="listitem"
                      key={portion.day}
                      aria-label={`Original day ${portion.day}: ${portion.title}. Ayahs ${portion.rangeLabel}.`}
                    >
                      <span className="original-schedule-reference-day">
                        Original day {portion.day.toLocaleString()}
                      </span>
                      <span className="original-schedule-reference-details">
                        <strong>{portion.title}</strong>
                        <span>Ayahs {portion.rangeLabel}</span>
                        {portion.sharedBoundaryNote && <span>{portion.sharedBoundaryNote}</span>}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          <div className="plan-navigation" aria-label="Reading plan navigation">
            <button
              type="button"
              className="plan-nav-button"
              onClick={() => { setPlanWindowDay(1); setPlanJumpValue("1"); }}
              disabled={visiblePlanStartDay <= 1}
              aria-label="Go to first plan day"
              data-testid="button-plan-first"
            >
              First
            </button>
            <button
              type="button"
              className="plan-nav-button"
              onClick={() => {
                const day = Math.max(1, visiblePlanStartDay - planWindowSize);
                setPlanWindowDay(day);
                setPlanJumpValue(String(day));
              }}
              disabled={visiblePlanStartDay <= 1}
              aria-label="Show previous 12 plan days"
              data-testid="button-plan-previous"
            >
              Previous
            </button>
            <form
              className="plan-jump-form"
              onSubmit={(event) => {
                event.preventDefault();
                const requestedDay = Number(planJumpValue);
                if (!Number.isFinite(requestedDay)) return;
                const day = Math.max(1, Math.min(planTotalDays, Math.floor(requestedDay)));
                setPlanWindowDay(day);
                setPlanJumpValue(String(day));
              }}
            >
              <label htmlFor="plan-day-jump">Jump to day</label>
              <input
                id="plan-day-jump"
                type="number"
                min="1"
                max={planTotalDays}
                step="1"
                inputMode="numeric"
                value={planJumpValue}
                onChange={(event) => setPlanJumpValue(event.target.value)}
                aria-label={`Jump to a day from 1 to ${planTotalDays}`}
                data-testid="input-plan-day-jump"
              />
              <button type="submit" className="plan-nav-button plan-jump-submit" data-testid="button-plan-jump">
                Go
              </button>
            </form>
            <button
              type="button"
              className="plan-nav-button"
              onClick={() => {
                const day = Math.min(planTotalDays, visiblePlanStartDay + planWindowSize);
                setPlanWindowDay(day);
                setPlanJumpValue(String(day));
              }}
              disabled={visiblePlanStartDay + planWindowSize > planTotalDays}
              aria-label="Show next 12 plan days"
              data-testid="button-plan-next"
            >
              Next
            </button>
            <button
              type="button"
              className="plan-nav-button"
              onClick={() => {
                const day = Math.max(1, planTotalDays - planWindowSize + 1);
                setPlanWindowDay(day);
                setPlanJumpValue(String(day));
              }}
              disabled={visiblePlanStartDay + planWindowSize > planTotalDays}
              aria-label="Go to final plan days"
              data-testid="button-plan-last"
            >
              Last
            </button>
          </div>

          <p className="plan-window-status" role="status" aria-live="polite" data-testid="status-plan-window">
            Showing days {visiblePlanStartDay.toLocaleString()}–{Math.min(planTotalDays, visiblePlanStartDay + planWindowSize - 1).toLocaleString()} of {planTotalDays.toLocaleString()}
          </p>

          <div className="plan-scroll inline-plan-list" role="list" aria-label={`${data.readingPlan ? scheduleOption?.name ?? "Reading plan" : "Juz reading plan"} days`}>
            {data.readingPlan ? visiblePlanPortions.map((portion) => {
              const isCurrent = portion.day === readingPlanDay;
              const linkedJuz = !isRemainingPagePlan && data.readingPlan?.scheduleId === "monthly-juz"
                ? juzSchedule[portion.day - 1]
                : undefined;
              const isTicked = Boolean(linkedJuz && (data.juzCompleted ?? []).includes(linkedJuz.number));
              const isComplete = isTicked || (
                portion.cumulativeEndPage !== null
                && readingPlanPagesLogged >= (
                  portion.isRemainingPlan
                    ? portion.cumulativeEndPage - (data.readingPlan?.completedPagesBeforePlan ?? 0)
                    : portion.cumulativeEndPage
                )
              );
              const statusText = portion.isRestDay
                ? "Rest day"
                : isComplete
                  ? "Completed from logged progress"
                  : isCurrent
                    ? "Today"
                    : `${portion.dailyPageTarget.toLocaleString()} pages suggested`;
              return (
                <div
                  key={portion.day}
                  className={`plan-row${isCurrent ? " is-current" : ""}`}
                  role="listitem"
                  aria-label={`Day ${portion.day}: ${statusText}`}
                >
                  <span className={`day-orange-pill${isCurrent ? "" : " day-muted-pill"}`}>
                    DAY {portion.day.toLocaleString()}
                  </span>
                  <div className="plan-row-info">
                    <strong>
                      {portion.isRemainingPlan && !portion.isRestDay
                        ? `${portion.dailyPageTarget.toLocaleString()} page-based pages`
                        : portion.title}
                    </strong>
                    <span>
                      {portion.isRestDay
                        ? "Rest day · 0 pages scheduled"
                        : portion.isRemainingPlan
                          ? `Page-based portion · ${portion.dailyPageTarget.toLocaleString()} suggested pages · ${formatPortionPageDetails(portion)}`
                          : `Ayahs ${portion.rangeLabel} · ${portion.dailyPageTarget.toLocaleString()} suggested pages · ${formatPortionPageDetails(portion)}`}
                    </span>
                    {formatPlanDayDate(planStartDate, portion.day) && (
                      <span className="plan-date">{formatPlanDayDate(planStartDate, portion.day)}</span>
                    )}
                    {linkedJuz && (
                      <button
                        type="button"
                        className="juz-contemplate-btn"
                        onClick={() => openTafsirForJuz(linkedJuz.number)}
                        aria-haspopup="dialog"
                        aria-label={`Contemplate Juz ${linkedJuz.number}`}
                        data-testid={`button-contemplate-juz-${linkedJuz.number}`}
                      >
                        <BookOpen size={15} aria-hidden="true" />
                        <span>Contemplate this Juz</span>
                      </button>
                    )}
                  </div>
                  <span className={`plan-status${isComplete ? " is-done" : ""}`} aria-label={statusText}>
                    {portion.isRestDay ? "Rest" : isComplete ? "Completed" : isCurrent ? "Today" : `${portion.dailyPageTarget.toLocaleString()} pages`}
                  </span>
                  {linkedJuz && (
                    <button
                      type="button"
                      className={`juz-check-btn${isTicked ? " is-done" : ""}`}
                      onClick={() => toggleJuz(linkedJuz)}
                      aria-pressed={isTicked}
                      aria-label={isTicked ? `Untick Juz ${linkedJuz.number}` : `Mark Juz ${linkedJuz.number} complete`}
                      data-testid={`button-juz-check-${linkedJuz.number}`}
                    >
                      {isTicked && <Check size={14} strokeWidth={2.6} aria-hidden="true" />}
                    </button>
                  )}
                </div>
              );
            }) : juzSchedule.slice(visiblePlanStartDay - 1, visiblePlanStartDay - 1 + planWindowSize).map((juz) => {
              const isCurrent = juz.number === activeDayNumber;
              const isTicked = (data.juzCompleted ?? []).includes(juz.number);
              const isComplete = isTicked || currentPage >= getMushafPage(juz.endSurahId, juz.endAyah);
              const statusText = isTicked
                ? "Completed with saved Juz check"
                : currentPage >= getMushafPage(juz.endSurahId, juz.endAyah)
                  ? "Completed from saved position"
                  : isCurrent
                    ? "Today"
                    : `${juz.verseCount.toLocaleString()} Ayahs`;
              return (
                <div
                  key={juz.number}
                  className={`plan-row${isCurrent ? " is-current" : ""}`}
                  role="listitem"
                  aria-label={`Day ${juz.number}: ${statusText}`}
                >
                  <span className={`day-orange-pill${isCurrent ? "" : " day-muted-pill"}`}>DAY {juz.number}</span>
                  <div className="plan-row-info">
                    <strong>Juz {juz.number} · {juz.title}</strong>
                    <span>{juz.rangeLabel}</span>
                    {formatPlanDayDate(planStartDate, juz.number) && <span className="plan-date">{formatPlanDayDate(planStartDate, juz.number)}</span>}
                    <button
                      type="button"
                      className="juz-contemplate-btn"
                      onClick={() => openTafsirForJuz(juz.number)}
                      aria-haspopup="dialog"
                      aria-label={`Contemplate Juz ${juz.number}`}
                      data-testid={`button-contemplate-juz-${juz.number}`}
                    >
                      <BookOpen size={15} aria-hidden="true" />
                      <span>Contemplate this Juz</span>
                    </button>
                  </div>
                  <span className={`plan-status${isComplete ? " is-done" : ""}`} aria-label={statusText}>
                    {isComplete ? "Completed" : isCurrent ? "Today" : `${juz.verseCount} Ayahs`}
                  </span>
                  <button
                    type="button"
                    className={`juz-check-btn${isTicked ? " is-done" : ""}`}
                    onClick={() => toggleJuz(juz)}
                    aria-pressed={isTicked}
                    aria-label={isTicked ? `Untick Juz ${juz.number}` : `Mark Juz ${juz.number} complete`}
                    data-testid={`button-juz-check-${juz.number}`}
                  >
                    {isTicked && <Check size={14} strokeWidth={2.6} aria-hidden="true" />}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* THIRD ROW: CURRENT JOURNEY + PAGES LEFT TODAY */}
        <section className="row-journey" aria-label="Current Quran journey">
          {/* Left 2/3 Card: Current Journey */}
          <article className="j-card journey-card">
            <div className="journey-header">
              <div>
                <h1 className="journey-heading">Current Journey</h1>
                <p className="journey-sub">Track your precise location in the Mushaf.</p>
              </div>

              <div className="journey-actions">
                <button
                  type="button"
                  className="pill-btn pill-secondary"
                  onClick={() => { setAudioError(""); setActiveModal("audio"); }}
                  data-testid="button-audio-progress"
                >
                  <Headphones size={16} strokeWidth={1.9} aria-hidden="true" />
                  <span>Audio Progress</span>
                </button>
                <button
                  type="button"
                  className="pill-btn pill-primary"
                  onClick={() => openLogModal()}
                  data-testid="button-log-progress"
                >
                  <Plus size={16} strokeWidth={2.2} aria-hidden="true" />
                  <span>Log Progress</span>
                </button>
              </div>
            </div>

            <div className="instruction-strip">
              <span>Tap a Surah below to log your reading.</span>
              <label className="inline-search">
                <Search size={15} aria-hidden="true" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Find Surah..."
                  aria-label="Filter Surahs"
                  data-testid="input-search-surah"
                />
              </label>
            </div>

            <div
              className="surah-scroll"
              role={visibleSurahs.length > 0 ? "list" : undefined}
              aria-label={visibleSurahs.length > 0 ? "Surah reading progress" : undefined}
            >
              {visibleSurahs.length === 0 ? (
                <p className="surah-empty" role="status">No Surahs match "{search}".</p>
              ) : (
                visibleSurahs.map((surah) => (
                  <div
                    key={surah.id}
                    role="listitem"
                    className="surah-item-row"
                  >
                    <button
                      type="button"
                      className="surah-item-action"
                      onClick={() => openLogModal(surah)}
                      aria-label={`Log reading progress for Surah ${surah.id}: ${surah.name}`}
                      data-testid={`button-surah-row-${surah.id}`}
                    >
                      <span className="surah-num">{String(surah.id).padStart(2, "0")}</span>

                      <span className="surah-eng-col">
                        <strong>{surah.name}</strong>
                        <small>{surah.verses} Ayahs</small>
                      </span>

                      <span className="surah-ar-col" lang="ar" dir="rtl">
                        {surah.arabic}
                      </span>
                    </button>
                    <span
                      className="surah-prog-col"
                      role="progressbar"
                      aria-label={`${surah.name} completion`}
                      aria-valuenow={Math.round(surah.percentage)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <span className="surah-pct-text">{Math.round(surah.percentage)}%</span>
                      <span className="thin-track surah-mini-track">
                        <span className="thin-fill" style={{ width: `${surah.percentage}%` }} />
                      </span>
                    </span>
                  </div>
                ))
              )}
            </div>
          </article>

          {/* Right 1/3 Companion Card: Pages Left Today */}
          <aside className="j-card companion-card" aria-label="Pages left today">
            <svg
              className="companion-ornament"
              viewBox="0 0 180 180"
              fill="none"
              aria-hidden="true"
            >
              <circle cx="90" cy="90" r="76" stroke="currentColor" strokeWidth="1" />
              <circle cx="90" cy="90" r="54" stroke="currentColor" strokeWidth="1" />
              <rect
                x="52"
                y="52"
                width="76"
                height="76"
                transform="rotate(45 90 90)"
                stroke="currentColor"
                strokeWidth="1"
              />
            </svg>
            <div className="companion-content">
              <span className="companion-big-num" data-testid="text-pages-left-today">
                {pagesLeftToday}
              </span>
              <span className="card-label companion-label">PAGES LEFT TODAY</span>
              <p className="companion-sub">
                {todayTarget === 0
                  ? "Rest day · no pages assigned; reading is still welcome."
                  : pagesLeftToday === 0
                    ? `Suggested ${todayTarget.toLocaleString()} pages completed`
                    : `${donePagesToday.toLocaleString()} of ${todayTarget.toLocaleString()} suggested pages logged`}
                {extraPagesToday > 0
                  ? ` · ${extraPagesToday.toLocaleString()} extra ${extraPagesToday === 1 ? "page" : "pages"} logged`
                  : ""}
              </p>
            </div>
          </aside>
        </section>
      </main>
      {/* MODAL 1: LOG PROGRESS */}
      <Dialog
        open={activeModal === "log" || activeModal === "salat"}
        onOpenChange={(open) => !open && setActiveModal(null)}
      >
        <DialogContent
          className={`j-modal${activeModal === "salat" ? " salat-entry-modal" : ""}`}
          overlayClassName={activeModal === "salat" ? "salat-entry-overlay" : undefined}
          data-testid={activeModal === "salat" ? "dialog-salat-entry" : "dialog-log-progress"}
        >
          {activeModal === "salat" ? (
            <>
              <DialogTitle className="j-modal-title salat-entry-title">
                Log {activeSalatIndex === null ? "Salah" : PORTION_NAMES[activeSalatIndex]}
              </DialogTitle>
              <DialogDescription className="j-modal-desc salat-entry-description">
                Save the pages read for this prayer. Your reading position will update with the shared page tally.
              </DialogDescription>
              <form className="salat-entry-form" onSubmit={handleSaveSalatLog}>
                <label className="salat-entry-field">
                  <span>PAGES READ THIS SESSION</span>
                  <div className="salat-number-control">
                    <input
                      autoFocus
                      className="salat-number-input"
                      type="number"
                      min={0}
                      max={salatSessionMaxPages}
                      step={1}
                      inputMode="numeric"
                      value={salatPagesInput}
                      onChange={(event) => setSalatPagesInput(event.target.value)}
                      aria-label="Pages read this session"
                      data-testid="input-salat-session-pages"
                    />
                    <div className="salat-number-stepper" aria-label="Adjust pages read">
                      <button
                        type="button"
                        onClick={() =>
                          setSalatPagesInput((value) =>
                            String(Math.min(salatSessionMaxPages, (Number(value) || 0) + 1)),
                          )
                        }
                        aria-label="Increase pages read"
                        disabled={Number(salatPagesInput) >= salatSessionMaxPages}
                      >
                        <Plus size={17} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSalatPagesInput((value) => String(Math.max(0, (Number(value) || 0) - 1)))
                        }
                        aria-label="Decrease pages read"
                        disabled={Number(salatPagesInput) <= 0}
                      >
                        <Minus size={17} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </label>
                <p className="salat-entry-target">
                  Suggested target: {activeSalatIndex === null ? 0 : portionTargets[activeSalatIndex]} pages
                </p>
                {salatLogError && <p className="j-error salat-entry-error" role="alert">{salatLogError}</p>}
                <button
                  type="submit"
                  className="salat-confirm-btn"
                  data-testid="button-confirm-salat-log"
                >
                  CONFIRM DAILY LOG
                </button>
                <button
                  type="button"
                  className="salat-cancel-btn"
                  onClick={() => setActiveModal(null)}
                  data-testid="button-cancel-salat-log"
                >
                  Cancel without saving
                </button>
              </form>
            </>
          ) : (
            <>
          <DialogTitle className="j-modal-title">Log Reading Progress</DialogTitle>
          <DialogDescription className="j-modal-desc">
            Enter either the Surah &amp; Ayah or the Madinah Mushaf page where you stopped. Both stay synced to your shared 604-page tally.
          </DialogDescription>

          <form className="j-form" onSubmit={handleSaveReading}>
            <div className="j-form-2">
              <label className="j-field">
                <span>Surah</span>
                <select
                  value={logSurahId}
                  onChange={(e) => {
                    const nextId = Number(e.target.value);
                    setLogSurahId(e.target.value);
                    const s = progress.surahs.find((item) => item.id === nextId);
                    const nextAyah = s && s.completed > 0 ? s.completed : 1;
                    setLogAyah(String(nextAyah));
                    setLogPage(String(getMushafPage(nextId, nextAyah)));
                  }}
                  data-testid="select-log-surah"
                >
                  {SURAHS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {String(s.id).padStart(2, "0")}. {s.name} ({s.verses})
                    </option>
                  ))}
                </select>
              </label>

              <label className="j-field">
                <span>Ayah (1–{selectedLogSurah.verses})</span>
                <input
                  type="number"
                  min={1}
                  max={selectedLogSurah.verses}
                  value={logAyah}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setLogAyah(raw);
                    const num = Number(raw);
                    if (Number.isInteger(num) && num >= 1 && num <= selectedLogSurah.verses) {
                      setLogPage(String(getMushafPage(selectedLogSurah.id, num)));
                    }
                  }}
                  required
                  data-testid="input-log-ayah"
                />
              </label>
            </div>

            <div className="j-form-2">
              <label className="j-field">
                <span>Mushaf Page (1–{TOTAL_MUSHAF_PAGES})</span>
                <input
                  type="number"
                  min={1}
                  max={TOTAL_MUSHAF_PAGES}
                  value={logPage}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setLogPage(raw);
                    const num = Number(raw);
                    if (Number.isInteger(num) && num >= 1 && num <= TOTAL_MUSHAF_PAGES) {
                      const range = getMushafPageRange(num);
                      setLogSurahId(String(range.endSurahId));
                      setLogAyah(String(range.endAyah));
                    }
                  }}
                  placeholder={`Page ${calculatedLogPage}`}
                  data-testid="input-log-page"
                />
              </label>

              <label className="j-field">
                <span>Date</span>
                <input
                  type="date"
                  value={logDate}
                  max={today}
                  onChange={(e) => setLogDate(e.target.value)}
                  required
                  data-testid="input-log-date"
                />
              </label>
            </div>

            <p className="j-page-sync-preview" data-testid="text-log-page-preview">
              Madinah Mushaf Page {activeLogPage}: {activeLogPageRangeLabel}
            </p>

            <label className="j-field">
              <span>Note (optional)</span>
              <input
                type="text"
                maxLength={250}
                value={logNotes}
                onChange={(e) => setLogNotes(e.target.value)}
                placeholder="A reflection or bookmark note..."
                data-testid="input-log-notes"
              />
            </label>

            {logError && <p className="j-error" role="alert">{logError}</p>}

            <div className="j-modal-actions">
              <button type="submit" className="pill-btn pill-primary" data-testid="button-submit-log">
                <Check size={16} aria-hidden="true" />
                <span>Save Position</span>
              </button>
            </div>
          </form>

          {sortedEntries.length > 0 && (
            <div className="j-modal-section">
              <p className="card-label">RECENT ENTRIES</p>
              <div className="mini-history-list">
                {sortedEntries.slice(0, 5).map((entry) => {
                  const s = getSurah(entry.surahId);
                  return (
                    <div key={entry.id} className="mini-history-row">
                      <div>
                        <strong>{s.name} {entry.ayah}</strong>
                        <span>
                          {entry.date} · Page {getEntryPage(entry)}{entry.notes ? ` · ${entry.notes}` : ""}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="icon-square-btn icon-sm"
                        onClick={() =>
                          update((c) => {
                            let nextChecks = c.portionChecks;
                            if (entry.salatKey) {
                              const [entryDate, idxStr] = entry.salatKey.split(":");
                              const idx = Number(idxStr);
                              const dayChecks = c.portionChecks[entryDate];
                              if (dayChecks && Number.isInteger(idx) && idx >= 0 && idx < dayChecks.length) {
                                const updatedDay = [...dayChecks];
                                updatedDay[idx] = false;
                                nextChecks = { ...c.portionChecks, [entryDate]: updatedDay };
                              }
                            }
                            return {
                              ...c,
                              portionChecks: nextChecks,
                              readingEntries: c.readingEntries.filter((x) => x.id !== entry.id),
                            };
                          })
                        }
                        aria-label={`Delete ${s.name} ${entry.ayah}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
            </>
          )}
        </DialogContent>
      </Dialog>
      {/* MODAL 2: AUDIO PROGRESS (INDEPENDENT BOOKMARKS) */}
      <Dialog open={activeModal === "audio"} onOpenChange={(o) => !o && setActiveModal(null)}>
        <DialogContent className="j-modal j-modal-wide" data-testid="dialog-audio-progress">
          <DialogTitle className="j-modal-title">Audio Progress</DialogTitle>
          <DialogDescription className="j-modal-desc">
            Keep YouTube and MP3 recitation timestamps separate from your Mushaf reading position.
          </DialogDescription>

          <form className="j-form" onSubmit={handleSaveAudio}>
            <div className="audio-type-tabs" role="group" aria-label="Bookmark type">
              <button
                type="button"
                className={`pill-btn ${audioType === "youtube" ? "pill-primary" : "pill-secondary"}`}
                onClick={() => setAudioType("youtube")}
                data-testid="button-audio-tab-youtube"
              >
                <Youtube size={15} aria-hidden="true" />
                <span>YouTube</span>
              </button>
              <button
                type="button"
                className={`pill-btn ${audioType === "audio" ? "pill-primary" : "pill-secondary"}`}
                onClick={() => setAudioType("audio")}
                data-testid="button-audio-tab-mp3"
              >
                <AudioLines size={15} aria-hidden="true" />
                <span>MP3 / Audio</span>
              </button>
            </div>

            <div className="j-form-2">
              <label className="j-field">
                <span>{audioType === "youtube" ? "YouTube URL" : "Audio Source or File"}</span>
                <input
                  type={audioType === "youtube" ? "url" : "text"}
                  value={audioSource}
                  onChange={(e) => setAudioSource(e.target.value)}
                  placeholder={audioType === "youtube" ? "https://youtube.com/watch?v=..." : "Surah Al-Baqarah.mp3"}
                  required
                  data-testid="input-audio-source"
                />
              </label>

              <label className="j-field">
                <span>Timestamp (MM:SS or HH:MM:SS)</span>
                <input
                  type="text"
                  value={audioTimestamp}
                  onChange={(e) => setAudioTimestamp(e.target.value)}
                  placeholder="00:45:20"
                  data-testid="input-audio-timestamp"
                />
              </label>
            </div>

            <div className="j-form-3">
              <label className="j-field">
                <span>Surah</span>
                <select
                  value={audioSurahId}
                  onChange={(e) => setAudioSurahId(e.target.value)}
                  data-testid="select-audio-surah"
                >
                  {SURAHS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id}. {s.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="j-field">
                <span>Ayah (opt.)</span>
                <input
                  type="number"
                  min={1}
                  max={selectedAudioSurah.verses}
                  value={audioAyah}
                  onChange={(e) => setAudioAyah(e.target.value)}
                  placeholder="—"
                />
              </label>

              <label className="j-field">
                <span>Reciter (opt.)</span>
                <input
                  type="text"
                  value={audioReciter}
                  onChange={(e) => setAudioReciter(e.target.value)}
                  placeholder="Mishary Alafasy"
                />
              </label>
            </div>

            {audioError && <p className="j-error" role="alert">{audioError}</p>}

            <div className="j-modal-actions">
              <button type="submit" className="pill-btn pill-primary" data-testid="button-save-audio">
                <Plus size={16} aria-hidden="true" />
                <span>Save Audio Bookmark</span>
              </button>
            </div>
          </form>

          <div className="j-modal-section">
            <p className="card-label">SAVED BOOKMARKS ({data.audioBookmarks.length})</p>
            {data.audioBookmarks.length === 0 ? (
              <p className="j-empty-copy">No audio bookmarks saved yet.</p>
            ) : (
              <div className="mini-history-list">
                {data.audioBookmarks.map((b) => {
                  const s = getSurah(b.surahId);
                  const ytUrl = b.type === "youtube" ? buildYouTubeTimestampUrl(b.source, b.seconds) : null;
                  return (
                    <div key={b.id} className="mini-history-row">
                      <div>
                        <strong>
                          {b.reciter ? `${b.reciter} · ` : ""}{s.name}{b.ayah ? ` ${b.ayah}` : ""}
                        </strong>
                        <span className="audio-meta-line">
                          <Clock3 size={13} aria-hidden="true" />
                          {formatSecondsToTimestamp(b.seconds)} · {b.type === "youtube" ? "YouTube" : b.source}
                        </span>
                      </div>
                      <div className="audio-row-btns">
                        {ytUrl && (
                          <a href={ytUrl} target="_blank" rel="noreferrer" className="pill-btn pill-soft-orange pill-xs">
                            <span>Resume</span>
                            <ArrowUpRight size={13} />
                          </a>
                        )}
                        <button
                          type="button"
                          className="icon-square-btn icon-sm"
                          onClick={() =>
                            update((c) => ({
                              ...c,
                              audioBookmarks: c.audioBookmarks.filter((x) => x.id !== b.id),
                            }))
                          }
                          aria-label={`Delete audio bookmark for ${s.name}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
      {/* MODAL 3: REWARDS & GEMS */}
      <Dialog open={activeModal === "rewards"} onOpenChange={(o) => !o && setActiveModal(null)}>
        <DialogContent className="j-modal j-modal-wide" data-testid="dialog-rewards">
          <DialogTitle className="j-modal-title">Rewards & Milestones</DialogTitle>
          <DialogDescription className="j-modal-desc">
            Symbolic Gems celebrating quiet consistency. Missing a day never erases your progress.
          </DialogDescription>

          <div className="reward-summary-row">
            <div className="reward-stat-box">
              <span className="card-label">CURRENT STREAK</span>
              <strong>{streak.current} {streak.current === 1 ? "day" : "days"}</strong>
            </div>
            <div className="reward-stat-box">
              <span className="card-label">LONGEST STREAK</span>
              <strong>{streak.longest} {streak.longest === 1 ? "day" : "days"}</strong>
            </div>
            <div className="reward-stat-box">
              <span className="card-label">TOTAL GEMS</span>
              <strong className="text-orange">{gems}</strong>
            </div>
          </div>

          <div className="milestone-modal-list">
            {milestones.map((m) => (
              <div key={m.id} className={`milestone-modal-row${m.earned ? " is-earned" : ""}`}>
                <span className="milestone-dot" aria-hidden="true">
                  {m.earned ? <CheckCircle2 size={18} /> : <Gem size={17} />}
                </span>
                <div className="milestone-text">
                  <strong>{m.label}</strong>
                  <span>{m.description}</span>
                </div>
                <span className="milestone-gems">{m.gems} {m.gems === 1 ? "Gem" : "Gems"}</span>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      {/* MODAL 4: CONTEMPLATE JUZ */}
      <Dialog open={activeModal === "contemplate"} onOpenChange={(o) => !o && setActiveModal(null)}>
        <DialogContent className="j-modal" data-testid="dialog-contemplate">
          {data.readingPlan && (
            data.readingPlan.scheduleId !== "monthly-juz" || isRemainingPagePlan
          ) ? (
            <>
              <p className="card-label">
                {readingPlanDay !== null
                  ? `DAY ${readingPlanDay} · ${scheduleOption?.name ?? "READING PLAN"}`
                  : schedulePhase === "upcoming"
                    ? "READING PLAN · STARTING SOON"
                    : "READING PLAN · COMPLETE"}
              </p>
              <DialogTitle className="j-modal-title">
                {schedulePortion?.title ?? scheduleOption?.name ?? "Reading schedule"}
              </DialogTitle>
              <DialogDescription className="j-modal-desc">
                {schedulePortion
                  ? isRemainingPagePlan
                    ? `Page-based portion · ${schedulePortion.dailyPageTarget.toLocaleString()} suggested pages · ${formatPortionPageDetails(schedulePortion)}`
                    : `Ayahs ${schedulePortion.rangeLabel} · ${schedulePortion.dailyPageTarget.toLocaleString()} suggested pages · ${formatPortionPageDetails(schedulePortion)}`
                  : schedulePhase === "upcoming"
                    ? `Begins ${formatDate(data.readingPlan.startDate)}`
                    : "The scheduled duration has ended. Your reading history remains available."}
              </DialogDescription>
              <p className="contemplate-copy">
                These page and Salah amounts are suggestions. Log what you actually read; saving a Salah entry updates the shared Quran position once and does not automatically mark this portion complete.
              </p>
              <div className="j-modal-actions">
                <button
                  type="button"
                  className="pill-btn pill-primary"
                  onClick={() => {
                    if (schedulePortion?.startSurahId) {
                      openLogModal(progress.surahs.find((surah) => surah.id === schedulePortion.startSurahId));
                    } else {
                      openLogModal();
                    }
                  }}
                  data-testid="button-log-schedule-portion"
                >
                  <BookOpen size={16} aria-hidden="true" />
                  <span>Log Reading</span>
                </button>
                <button
                  type="button"
                  className="pill-btn pill-secondary"
                  onClick={() => openLogModal()}
                >
                  <span>Log Specific Ayah</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="card-label">DAY {activeDayNumber} · JUZ {suggestedJuz.number}</p>
              <DialogTitle className="j-modal-title">{suggestedJuz.title}</DialogTitle>
              <DialogDescription className="j-modal-desc">
                {suggestedJuz.rangeLabel} · {suggestedJuz.verseCount} Ayahs in this Juz.
              </DialogDescription>

              <p className="contemplate-copy">
                Pause before reading to renew your intention. Reading {portionTargets[0]} pages after each of the five daily prayers steadily completes one Juz each day.
              </p>

              <div className="j-modal-actions">
                <button type="button" className="pill-btn pill-primary" onClick={handleLogSuggestedJuz} data-testid="button-log-juz">
                  <Check size={16} aria-hidden="true" />
                  <span>Mark Juz {suggestedJuz.number} Complete</span>
                </button>
                <button
                  type="button"
                  className="pill-btn pill-secondary"
                  onClick={() => openLogModal(progress.surahs.find((s) => s.id === suggestedJuz.startSurahId))}
                >
                  <span>Log Specific Ayah</span>
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={activeModal === "tafsir"} onOpenChange={(o) => !o && setActiveModal(null)}>
        <DialogContent className="j-modal j-modal-wide tafsir-modal" data-testid="dialog-tafsir-resources">
          {selectedTafsirJuz ? (
            <>
              <p className="card-label">JUZ {selectedTafsirJuz.number}</p>
              <DialogTitle className="j-modal-title">Contemplate this Juz</DialogTitle>
              <DialogDescription className="j-modal-desc">
                Juz {selectedTafsirJuz.number} covers {selectedTafsirJuz.rangeLabel} ({selectedTafsirJuz.verseCount} Ayahs).
                The videos cover whole Surahs; find your place within each video.
              </DialogDescription>
              <details className="tafsir-about">
                <summary
                  className="tafsir-about-summary"
                  aria-controls="about-this-tafsir-content"
                >
                  <span>About this Tafsir</span>
                  <ChevronDown size={16} aria-hidden="true" />
                </summary>
                <div className="tafsir-about-content" id="about-this-tafsir-content">
                  <p className="tafsir-about-title">
                    <strong>Al-Mukhtasar fī Tafsīr al-Qurʾān al-Karīm</strong>
                  </p>
                  <p className="tafsir-about-arabic" lang="ar" dir="rtl">
                    المختصر في تفسير القرآن الكريم
                  </p>
                  <p className="tafsir-about-copy">
                    A concise, abridged compilation of Quranic tafsir, recommended by Shaykh ʿAbd al-ʿAzīz Āl al-Shaykh (رحمه الله) and Shaykh Ṣāliḥ Āl al-Shaykh.
                  </p>
                </div>
              </details>
              <div className="tafsir-surah-list" aria-label={`Surahs included in Juz ${selectedTafsirJuz.number}`}>
                {selectedTafsirSegments.map((segment) => (
                  <section
                    className="tafsir-surah-card"
                    key={segment.surahId}
                    aria-labelledby={`tafsir-surah-${segment.surahId}`}
                  >
                    <div className="tafsir-surah-heading">
                      <h3 id={`tafsir-surah-${segment.surahId}`}>
                        {segment.surahId}. {segment.name}
                        <span> · Ayahs {segment.startAyah}–{segment.endAyah}</span>
                      </h3>
                      <span className="tafsir-surah-arabic" lang="ar" dir="rtl">{segment.arabic}</span>
                    </div>
                    <div className="tafsir-language-grid">
                      {TAFSIR_LANGUAGES.map((language) => {
                        const video = getVerifiedTafsirVideo(language.id, segment.surahId);
                        return (
                          <section
                            className="tafsir-language-option"
                            key={language.id}
                            aria-label={`${language.label} Tafsir`}
                          >
                            <h4>
                              {language.id === "en"
                                ? language.nativeLabel
                                : (
                                  <>
                                    <span lang="ar" dir="rtl">{language.nativeLabel}</span>
                                    <span className="tafsir-language-translation" dir="ltr"> ({language.label})</span>
                                  </>
                                )}
                            </h4>
                            <a
                              className="tafsir-resource-link"
                              href={video?.url ?? language.playlistUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={
                                video
                                  ? `Open verified ${language.label} Tafsir video for Surah ${segment.name} in a new tab`
                                  : `Open full playlist and find Surah ${segment.name} in ${language.label} in a new tab`
                              }
                              data-testid={`link-tafsir-${language.id}-${segment.surahId}`}
                            >
                              <span>
                                {video ? "Open verified video" : "Open full playlist — find this Surah"}
                              </span>
                              <ArrowUpRight size={15} aria-hidden="true" />
                            </a>
                          </section>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            </>
          ) : (
            <>
              <DialogTitle className="j-modal-title">Contemplate this Juz</DialogTitle>
              <DialogDescription className="j-modal-desc">
                The selected Juz could not be found in the current schedule.
              </DialogDescription>
            </>
          )}
        </DialogContent>
      </Dialog>
      {/* MODAL 6: SETTINGS & BACKUP */}
      <Dialog open={activeModal === "settings"} onOpenChange={(o) => !o && setActiveModal(null)}>
        <DialogContent className="j-modal" aria-modal="true" data-testid="dialog-settings">
          <DialogTitle className="j-modal-title">Settings & Backup</DialogTitle>
          <DialogDescription className="j-modal-desc">
            Change your reading schedule, customize daily prayer targets, and back up your local journal data.
          </DialogDescription>

          <form className="j-form" onSubmit={handleSaveSettings}>
            <label className="j-field">
              <span>Day 1 Start Date (optional)</span>
              <input
                type="date"
                value={goalStartInput}
                onChange={(e) => setGoalStartInput(e.target.value)}
                data-testid="input-goal-start-date"
              />
            </label>

            <div className="salat-settings-grid">
              {PORTION_NAMES.map((name, index) => (
                <label className="j-field" key={name}>
                  <span>{name}</span>
                  <input
                    type="number"
                    min={0}
                    max={99}
                    value={targetInputs[index] ?? "4"}
                    onChange={(e) =>
                      setTargetInputs((cur) => cur.map((v, i) => (i === index ? e.target.value : v)))
                    }
                    aria-label={`${name} page target`}
                  />
                </label>
              ))}
            </div>

            <div className="j-modal-actions">
              <button type="submit" className="pill-btn pill-primary" data-testid="button-save-settings">
                <span>Save Schedule</span>
              </button>
            </div>
          </form>

          <section className="j-modal-section" data-testid="settings-reading-plan">
            <p className="card-label">CHANGE READING PLAN</p>
            <p className="settings-plan-copy">
              Reopen the schedule-selection screen, choose one of the four plans, then decide whether to start fresh or keep your records and use the remaining pages.
            </p>
            <div className="j-modal-actions">
              <button
                type="button"
                className="pill-btn pill-primary"
                onClick={openScheduleSelection}
                data-testid="button-open-schedule-selection"
              >
                <span>Choose a new schedule</span>
              </button>
            </div>
          </section>

          <div className="j-modal-section">
            <p className="card-label">LOCAL DATA BACKUP</p>
            <div className="backup-btn-row">
              <button type="button" className="pill-btn pill-secondary" onClick={exportBackup} data-testid="button-export-backup">
                <Download size={15} aria-hidden="true" />
                <span>Export JSON</span>
              </button>
              <label className="pill-btn pill-secondary file-pill">
                <Upload size={15} aria-hidden="true" />
                <span>Restore JSON</span>
                <input type="file" accept="application/json,.json" onChange={importBackup} />
              </label>
              <button type="button" className="pill-btn pill-danger" onClick={clearAllData} data-testid="button-clear-data">
                <Trash2 size={15} aria-hidden="true" />
                <span>Clear Data</span>
              </button>
            </div>
            {settingsNotice && <p className="j-status" role="status">{settingsNotice}</p>}
            <p className="j-source-note">
              Surah and Juz metadata sourced from{" "}
              <a href="https://quran.com" target="_blank" rel="noreferrer">Quran.com</a>.
            </p>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog
        open={scheduleChangeStep === "choosing" || scheduleChangeStep === "confirming-reset"}
        onOpenChange={(open) => !open && closeScheduleChangeFlow()}
      >
        <DialogContent className="j-modal j-modal-wide" data-testid="dialog-schedule-change">
          {scheduleChangeStep === "choosing" ? (
            <>
              <DialogTitle className="j-modal-title">How should this schedule begin?</DialogTitle>
              <DialogDescription className="j-modal-desc">
                You selected {pendingScheduleOption?.name ?? "a new reading schedule"}. Choose whether to start over or keep all existing records.
              </DialogDescription>
              {pendingScheduleSelection && pendingRemainingPlanPreview && (
                <div className="schedule-choice-summary" data-testid="text-schedule-choice-preview">
                  <p>
                    {pendingScheduleSelection.durationDays} days · {pendingScheduleSelection.completions} {pendingScheduleSelection.completions === 1 ? "Khatm" : "Khatms"} · Starts {formatDate(pendingScheduleSelection.startDate)}
                  </p>
                  <p>
                    Current position: Page {currentPage || "not set"} of {TOTAL_MUSHAF_PAGES}. Keeping history would start at page {pendingRemainingPlanPreview.startPage} with {pendingRemainingPlanPreview.remainingPages.toLocaleString()} pages remaining.
                  </p>
                  <p>
                    Remaining-page schedules use page-based daily portions rather than the original full-plan Surah/Juz groupings.
                  </p>
                </div>
              )}
              {pendingRemainingPlanPreview?.remainingPages === 0 && (
                <p className="j-status" role="status" data-testid="status-schedule-already-complete">
                  This plan is already complete at your current position. Keeping history will not restart it; choose “Start from scratch” if you want to begin again.
                </p>
              )}
              {scheduleFlowNotice && (
                <p className="j-status" role="alert" data-testid="status-schedule-flow">
                  {scheduleFlowNotice}
                </p>
              )}
              <div className="schedule-change-actions">
                <button
                  type="button"
                  className="pill-btn pill-danger"
                  onClick={() => {
                    setScheduleFlowNotice("");
                    setScheduleChangeStep("confirming-reset");
                  }}
                  data-testid="button-start-schedule-from-scratch"
                >
                  Start from scratch
                </button>
                <button
                  type="button"
                  className="pill-btn pill-primary"
                  onClick={handleKeepHistoryAndRecalculate}
                  disabled={!pendingPlanInputsValid || !pendingRemainingPlanPreview || pendingRemainingPlanPreview.remainingPages === 0}
                  data-testid="button-keep-history-recalculate"
                >
                  Keep records and recalculate
                </button>
              </div>
              <button
                type="button"
                className="text-chevron-btn"
                onClick={() => {
                  setScheduleFlowNotice("");
                  setScheduleChangeStep("selecting");
                }}
                data-testid="button-back-to-schedule-selection"
              >
                Choose a different schedule
              </button>
            </>
          ) : (
            <>
              <DialogTitle className="j-modal-title">Confirm starting from scratch</DialogTitle>
              <DialogDescription className="j-modal-desc">
                This permanently replaces the MyWirdy data saved in this browser. Download a backup first if you may want these records later.
              </DialogDescription>
              <div className="reset-data-list" data-testid="list-data-cleared-on-restart">
                <p>Starting fresh will delete:</p>
                <ul>
                  <li>Reading history and notes</li>
                  <li>Audio bookmarks, timestamps, and notes</li>
                  <li>Salah checks and recorded page counts</li>
                  <li>Juz completion checks</li>
                  <li>Saved Quran position and derived progress</li>
                  <li>Custom Salah targets and reminder settings</li>
                  <li>The previous reading plan and its progress baseline</li>
                </ul>
                <p>
                  The schedule you selected and its start date will be kept. JSON backup files downloaded outside MyWirdy will not be deleted.
                </p>
              </div>
              {scheduleFlowNotice && (
                <p className="j-error" role="alert" data-testid="status-schedule-flow">
                  {scheduleFlowNotice}
                </p>
              )}
              <div className="schedule-change-actions">
                <button
                  type="button"
                  className="pill-btn pill-secondary"
                  onClick={() => {
                    setScheduleFlowNotice("");
                    setScheduleChangeStep("choosing");
                  }}
                  data-testid="button-cancel-fresh-start"
                >
                  Cancel and keep my data
                </button>
                <button
                  type="button"
                  className="pill-btn pill-danger"
                  onClick={handleStartFreshWithSelectedPlan}
                  data-testid="button-confirm-fresh-start"
                >
                  Delete saved data and start fresh
                </button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      {/* MODAL 7: PROFILE / JOURNAL SUMMARY */}
      <Dialog open={activeModal === "profile"} onOpenChange={(o) => !o && setActiveModal(null)}>
        <DialogContent className="j-modal" data-testid="dialog-profile">
          <DialogTitle className="j-modal-title">Your Quran Journal</DialogTitle>
          <DialogDescription className="j-modal-desc">
            Everything stays private on this device — no account or cloud tracking.
          </DialogDescription>

          <div className="reward-summary-row">
            <div className="reward-stat-box">
              <span className="card-label">AYAHS READ</span>
              <strong>{progress.completedAyahs.toLocaleString()}</strong>
            </div>
            <div className="reward-stat-box">
              <span className="card-label">SURAHS DONE</span>
              <strong>{progress.completedSurahs} / 114</strong>
            </div>
            <div className="reward-stat-box">
              <span className="card-label">STREAK</span>
              <strong>{streak.current}d</strong>
            </div>
          </div>

          <div className="privacy-box">
            <ShieldCheck size={18} aria-hidden="true" />
            <span>
              {TOTAL_AYAHS - progress.completedAyahs > 0
                ? `${(TOTAL_AYAHS - progress.completedAyahs).toLocaleString()} Ayahs remaining across the Quran.`
                : "You have completed all 6,236 Ayahs of the Quran."}
            </span>
          </div>

          <div className="j-modal-actions">
            <button
              type="button"
              className="pill-btn pill-soft-orange"
              onClick={() => setActiveModal("settings")}
            >
              <Sparkles size={15} aria-hidden="true" />
              <span>Manage Schedule & Backup</span>
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default App;
