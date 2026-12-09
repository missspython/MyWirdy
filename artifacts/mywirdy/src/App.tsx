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
import {
  buildYouTubeTimestampUrl,
  calculateMilestones,
  EMPTY_DATA,
  formatSecondsToTimestamp,
  getJuzSchedule,
  getMushafPage,
  getOverallProgress,
  getPlanDay,
  getPortionTargets,
  getStreaks,
  getSurah,
  isValidWirdyData,
  isValidYouTubeUrl,
  localDateString,
  newId,
  parseTimestampToSeconds,
  PORTION_NAMES,
  SURAHS,
  TOTAL_AYAHS,
  type AudioBookmark,
  type ReadingEntry,
  type WirdyData,
} from "@/lib/wirdy-data";

const STORAGE_KEY = "mywirdy-v1";

type LoadResult = { data: WirdyData; error: string | null };

function readSavedData(): LoadResult {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { data: EMPTY_DATA, error: null };
    const parsed: unknown = JSON.parse(raw);
    if (!isValidWirdyData(parsed)) {
      return {
        data: EMPTY_DATA,
        error: "Saved MyWirdy data has an unsupported format. Existing browser data was preserved.",
      };
    }
    return { data: parsed, error: null };
  } catch {
    return {
      data: EMPTY_DATA,
      error: "MyWirdy could not read saved browser data. Existing data was preserved.",
    };
  }
}

function useWirdyData() {
  const [loaded, setLoaded] = useState<LoadResult>(readSavedData);

  useEffect(() => {
    if (loaded.error) return;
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
    setLoaded((current) => ({ ...current, data: change(current.data) }));
  };

  const reset = () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
      setLoaded({ data: EMPTY_DATA, error: null });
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
      setLoaded({ data: next, error: null });
      return true;
    } catch {
      setLoaded((current) => ({
        ...current,
        error: "MyWirdy could not import data into this browser.",
      }));
      return false;
    }
  };

  return { data: loaded.data, error: loaded.error, update, reset, importData };
}

type SurahProgress = ReturnType<typeof getOverallProgress>["surahs"][number];
type ActiveModal =
  | null
  | "log"
  | "audio"
  | "rewards"
  | "contemplate"
  | "plan"
  | "settings"
  | "profile";

function App() {
  const { data, error, update, reset, importData } = useWirdyData();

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
  const activeDayNumber = planDay ?? Math.min(30, progress.completedJuzs + 1);
  const suggestedJuz = juzSchedule[activeDayNumber - 1] ?? juzSchedule[0];

  const portionTargets = getPortionTargets(data.portionTargets, planDay);
  const todayChecks = data.portionChecks[today] ?? [false, false, false, false, false];
  const todayTarget = portionTargets.reduce((sum, pages) => sum + pages, 0);
  const donePagesToday = todayChecks.reduce(
    (sum, checked, index) => sum + (checked ? portionTargets[index] : 0),
    0,
  );
  const pagesLeftToday = Math.max(0, todayTarget - donePagesToday);
  const remainingTotalPages = Math.max(0, 604 - progress.pagesCompleted);

  // UI State
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [search, setSearch] = useState("");
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Log Progress modal state
  const [logSurahId, setLogSurahId] = useState("1");
  const [logAyah, setLogAyah] = useState("1");
  const [logPage, setLogPage] = useState("");
  const [logDate, setLogDate] = useState(today);
  const [logNotes, setLogNotes] = useState("");
  const [logError, setLogError] = useState("");

  // Audio Progress modal state
  const [audioType, setAudioType] = useState<"youtube" | "audio">("youtube");
  const [audioSource, setAudioSource] = useState("");
  const [audioReciter, setAudioReciter] = useState("");
  const [audioSurahId, setAudioSurahId] = useState("1");
  const [audioAyah, setAudioAyah] = useState("");
  const [audioTimestamp, setAudioTimestamp] = useState("");
  const [audioNotes, setAudioNotes] = useState("");
  const [audioError, setAudioError] = useState("");

  // Settings modal state
  const [goalStartInput, setGoalStartInput] = useState(data.goalStartDate ?? "");
  const [targetInputs, setTargetInputs] = useState(data.portionTargets.map(String));
  const [settingsNotice, setSettingsNotice] = useState("");

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const openLogModal = (surah?: SurahProgress) => {
    setLogError("");
    if (surah) {
      setLogSurahId(String(surah.id));
      setLogAyah(String(Math.min(surah.verses, Math.max(1, surah.completed || 1))));
    } else if (lastEntry) {
      setLogSurahId(String(lastEntry.surahId));
      setLogAyah(String(lastEntry.ayah));
    } else {
      setLogSurahId("1");
      setLogAyah("1");
    }
    setLogPage("");
    setLogDate(today);
    setLogNotes("");
    setActiveModal("log");
  };

  const toggleSalatPortion = (index: number) => {
    const nextChecked = !todayChecks[index];
    update((current) => {
      const currentChecks = current.portionChecks[today] ?? [false, false, false, false, false];
      const nextChecks = [...currentChecks];
      nextChecks[index] = !nextChecks[index];
      return { ...current, portionChecks: { ...current.portionChecks, [today]: nextChecks } };
    });
    if (nextChecked) {
      setToastMessage(`${PORTION_NAMES[index]} logged (${portionTargets[index]} pages).`);
    }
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
    if (pageVal !== null && (!Number.isInteger(pageVal) || pageVal < 1 || pageVal > 604)) {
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

  const handleLogSuggestedJuz = () => {
    const endSurah = getSurah(suggestedJuz.endSurahId);
    const entry: ReadingEntry = {
      id: newId(),
      surahId: suggestedJuz.endSurahId,
      ayah: suggestedJuz.endAyah,
      page: endSurah.pageEnd,
      date: today,
      notes: `Completed Juz ${suggestedJuz.number}`,
    };
    update((current) => ({ ...current, readingEntries: [entry, ...current.readingEntries] }));
    setActiveModal(null);
    setToastMessage(`Logged Juz ${suggestedJuz.number} (${endSurah.name} ${suggestedJuz.endAyah}).`);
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

  const visibleSurahs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return progress.surahs;
    return progress.surahs.filter((s) =>
      `${s.id} ${s.name} ${s.arabic} ${s.translation}`.toLowerCase().includes(q),
    );
  }, [progress.surahs, search]);

  const progressDisplayPercent =
    progress.percentage === 0
      ? "0%"
      : progress.percentage < 1
        ? `${progress.percentage.toFixed(1)}%`
        : `${Math.round(progress.percentage)}%`;

  const selectedLogSurah = getSurah(Number(logSurahId));
  const parsedLogAyah = Number(logAyah);
  const calculatedLogPage =
    Number.isInteger(parsedLogAyah) && parsedLogAyah >= 1 && parsedLogAyah <= selectedLogSurah.verses
      ? getMushafPage(selectedLogSurah.id, parsedLogAyah)
      : selectedLogSurah.pageStart;
  const selectedAudioSurah = getSurah(Number(audioSurahId));

  return (
    <div className="journal-app">
      <a className="skip-link" href="#dashboard-main">Skip to main content</a>

      {/* Slim Horizontal Header */}
      <header className="journal-header">
        <div className="journal-container header-row">
          <div className="brand-lockup">
            <span className="brand-square" aria-hidden="true">
              <BookOpen size={20} strokeWidth={2} />
            </span>
            <div className="brand-names">
              <span className="brand-title">MyWirdy</span>
              <span className="brand-tagline">PERSONAL QURAN JOURNAL</span>
            </div>
          </div>

          <div className="header-actions">
            <button
              type="button"
              className="icon-square-btn"
              onClick={() => { setSettingsNotice(""); setActiveModal("settings"); }}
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
            <p className="card-label">TOTAL QURAN PROGRESS</p>
            <div className="stat-big-number" data-testid="text-total-progress">
              {progressDisplayPercent}
            </div>
            <div
              className="thin-track"
              role="progressbar"
              aria-label="Total Quran progress"
              aria-valuenow={Math.round(progress.percentage)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span className="thin-fill" style={{ width: `${progress.percentage}%` }} />
            </div>
            <p className="stat-foot" data-testid="text-page-of-604">
              Page {progress.pagesCompleted} of 604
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
                  Page {lastEntry.page ?? getMushafPage(lastEntry.surahId, lastEntry.ayah)}
                </p>
              </>
            ) : (
              <>
                <h2 className="location-serif location-empty" data-testid="text-current-location">
                  No position logged
                </h2>
                <p className="stat-foot">Page 0</p>
              </>
            )}
          </article>

          {/* Card 3: Remaining Tally */}
          <article className="j-card stat-card">
            <p className="card-label">REMAINING TALLY</p>
            <div className="tally-row">
              <span className="stat-big-number" data-testid="text-remaining-pages">
                {remainingTotalPages}
              </span>
              <span className="tally-sub">PAGES LEFT TOTAL</span>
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
            <p className="card-label">DAILY SALAT READING LOG</p>
            <div className="salat-columns" role="group" aria-label="Daily Salat reading pages">
              {PORTION_NAMES.map((name, index) => {
                const isDone = Boolean(todayChecks[index]);
                const targetPgs = portionTargets[index];
                return (
                  <div className="salat-col" key={name}>
                    <span className="salat-name">{name.toUpperCase()}</span>
                    <button
                      type="button"
                      className={`salat-plus-btn${isDone ? " is-done" : ""}`}
                      onClick={() => toggleSalatPortion(index)}
                      aria-pressed={isDone}
                      aria-label={`${name}: ${isDone ? `${targetPgs} pages logged` : `Log ${targetPgs} pages`}`}
                      data-testid={`button-salat-${name.toLowerCase()}`}
                    >
                      {isDone ? <Check size={18} strokeWidth={2.2} /> : <Plus size={18} strokeWidth={2} />}
                    </button>
                    <span className="salat-pgs-label">PGS</span>
                    <span className="salat-pgs-count">
                      {isDone ? targetPgs : 0}/{targetPgs}
                    </span>
                  </div>
                );
              })}
            </div>
          </article>

          {/* Right Card: Suggested Reading Target */}
          <article className="j-card target-card">
            <div className="target-top-row">
              <span className="day-orange-pill">DAY {activeDayNumber}</span>
              <span className="card-label">SUGGESTED TARGET</span>
            </div>

            <div className="target-body">
              <h2 className="target-serif" data-testid="text-suggested-target">
                Juz {suggestedJuz.number} · {suggestedJuz.title}
              </h2>
              <p className="target-range">{suggestedJuz.rangeLabel}</p>
            </div>

            <div className="target-footer">
              <button
                type="button"
                className="pill-btn pill-soft-orange"
                onClick={() => setActiveModal("contemplate")}
                data-testid="button-contemplate-juz"
              >
                Contemplate Juz
              </button>

              <div className="target-footer-right">
                <span className="cycle-label">30-DAY CYCLE</span>
                <button
                  type="button"
                  className="text-chevron-btn"
                  onClick={() => setActiveModal("plan")}
                  data-testid="button-view-full-plan"
                >
                  <span>View Full Plan</span>
                  <ChevronDown size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
          </article>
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

            <div className="surah-scroll" role="list" aria-label="All 114 Surahs">
              {visibleSurahs.length === 0 ? (
                <p className="surah-empty">No Surahs match "{search}".</p>
              ) : (
                visibleSurahs.map((surah) => (
                  <button
                    key={surah.id}
                    type="button"
                    role="listitem"
                    className="surah-item-row"
                    onClick={() => openLogModal(surah)}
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
                  </button>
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
                {pagesLeftToday === 0
                  ? `All ${todayTarget} pages completed today`
                  : `${donePagesToday} of ${todayTarget} pages logged today`}
              </p>
            </div>
          </aside>
        </section>
      </main>

      {/* MODAL 1: LOG PROGRESS */}
      <Dialog open={activeModal === "log"} onOpenChange={(o) => !o && setActiveModal(null)}>
        <DialogContent className="j-modal" data-testid="dialog-log-progress">
          <DialogTitle className="j-modal-title">Log Reading Progress</DialogTitle>
          <DialogDescription className="j-modal-desc">
            Select your Surah and Ayah. Mushaf page is optional — pages read are calculated automatically.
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
                    setLogAyah(String(s && s.completed > 0 ? s.completed : 1));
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
                  onChange={(e) => setLogAyah(e.target.value)}
                  required
                  data-testid="input-log-ayah"
                />
              </label>
            </div>

            <div className="j-form-2">
              <label className="j-field">
                <span>Mushaf Page (optional)</span>
                <input
                  type="number"
                  min={1}
                  max={604}
                  value={logPage}
                  onChange={(e) => setLogPage(e.target.value)}
                  placeholder={`Auto: Page ${calculatedLogPage}`}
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
                          {entry.date} · Page {entry.page ?? getMushafPage(entry.surahId, entry.ayah)}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="icon-square-btn icon-sm"
                        onClick={() =>
                          update((c) => ({
                            ...c,
                            readingEntries: c.readingEntries.filter((x) => x.id !== entry.id),
                          }))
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
        </DialogContent>
      </Dialog>

      {/* MODAL 5: FULL 30-DAY PLAN */}
      <Dialog open={activeModal === "plan"} onOpenChange={(o) => !o && setActiveModal(null)}>
        <DialogContent className="j-modal j-modal-wide" data-testid="dialog-full-plan">
          <DialogTitle className="j-modal-title">30-Day Reading Plan</DialogTitle>
          <DialogDescription className="j-modal-desc">
            Complete all 30 Juz of the Quran at a steady daily pace (20 pages per day across 5 prayers).
          </DialogDescription>

          <div className="plan-scroll">
            {juzSchedule.map((juz) => {
              const isCurrent = juz.number === activeDayNumber;
              const isComplete = juz.number <= progress.completedJuzs;
              return (
                <div key={juz.number} className={`plan-row${isCurrent ? " is-current" : ""}`}>
                  <span className={`day-orange-pill${isCurrent ? "" : " day-muted-pill"}`}>
                    DAY {juz.number}
                  </span>
                  <div className="plan-row-info">
                    <strong>Juz {juz.number} · {juz.title}</strong>
                    <span>{juz.rangeLabel}</span>
                  </div>
                  <span className={`plan-status${isComplete ? " is-done" : ""}`}>
                    {isComplete ? "Completed" : isCurrent ? "Today" : `${juz.verseCount} Ayahs`}
                  </span>
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL 6: SETTINGS & BACKUP */}
      <Dialog open={activeModal === "settings"} onOpenChange={(o) => !o && setActiveModal(null)}>
        <DialogContent className="j-modal" data-testid="dialog-settings">
          <DialogTitle className="j-modal-title">Settings & Backup</DialogTitle>
          <DialogDescription className="j-modal-desc">
            Customize your daily prayer page targets and back up your local journal data.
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
