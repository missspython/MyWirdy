import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  ArrowDownToLine,
  ArrowUpRight,
  AudioLines,
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Clock3,
  Download,
  Gem,
  Heart,
  LockKeyhole,
  MoonStar,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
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
  getGoalPagesCompleted,
  getGoalTotalPages,
  getOverallProgress,
  getPlanDay,
  getPlanPhase,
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
        error: "Saved MyWirdy data has an unsupported format. Your existing browser data was not changed.",
      };
    }
    return { data: parsed, error: null };
  } catch {
    return {
      data: EMPTY_DATA,
      error: "MyWirdy could not read saved browser data. Your existing data was not changed.",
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

const DAILY_ENCOURAGEMENTS = [
  "A little progress is still progress. Keep going at your own pace.",
  "Welcome back. Pick up right where you left off — every Ayah counts.",
  "One step at a time, one Ayah at a time. Your consistency matters.",
  "Four pages after each prayer gently carries you through the Quran in 30 days.",
  "Every return to the Quran is a meaningful moment. Keep building your daily wird.",
];

const SAVE_ENCOURAGEMENTS = [
  "Well done — your reading progress is saved. May it bring calm and clarity.",
  "Progress logged. Even a few verses each day build a lasting habit.",
  "Saved! Every Ayah brings you closer to your Ramadan goal.",
  "Beautiful consistency. You are moving forward one step at a time.",
];

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

type SurahProgress = ReturnType<typeof getOverallProgress>["surahs"][number];

function App() {
  const { data, error, update, reset, importData } = useWirdyData();

  const progress = useMemo(() => getOverallProgress(data.readingEntries), [data.readingEntries]);
  const activityDates = useMemo(
    () => Object.entries(data.portionChecks).filter(([, checks]) => checks.some(Boolean)).map(([date]) => date),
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
    () => [...data.readingEntries].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [data.readingEntries],
  );
  const lastEntry = sortedEntries[0];
  const latestYoutubeEntry = useMemo(
    () => sortedEntries.find((entry) => entry.youtubeUrl && isValidYouTubeUrl(entry.youtubeUrl)),
    [sortedEntries],
  );
  const latestAudioEntry = useMemo(
    () => sortedEntries.find((entry) => (entry.mp3Minutes ?? 0) > 0 || Boolean(entry.mp3Source)),
    [sortedEntries],
  );

  const today = localDateString();
  const planDay = getPlanDay(data.goalStartDate);
  const planPhase = getPlanPhase(data.goalStartDate);
  const portionTargets = getPortionTargets(data.portionTargets, planDay);
  const todayChecks = data.portionChecks[today] ?? [false, false, false, false, false];
  const todayTarget = portionTargets.reduce((sum, pages) => sum + pages, 0);
  const donePages = todayChecks.reduce((sum, checked, index) => sum + (checked ? portionTargets[index] : 0), 0);
  const planPagesDone = getGoalPagesCompleted(data);
  const planPagesTotal = getGoalTotalPages(data);

  // Daily motivational message
  const dayMessageIndex = Math.floor(Date.now() / 86400000) % DAILY_ENCOURAGEMENTS.length;
  const [celebration, setCelebration] = useState<{ title: string; body: string } | null>(null);

  // Daily Reading Log form state
  const [surahId, setSurahId] = useState(String(lastEntry?.surahId ?? 1));
  const [ayah, setAyah] = useState(String(lastEntry?.ayah ?? 1));
  const [page, setPage] = useState(lastEntry?.page ? String(lastEntry.page) : "");
  const [date, setDate] = useState(today);
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [youtubeTimestamp, setYoutubeTimestamp] = useState("");
  const [mp3Minutes, setMp3Minutes] = useState("");
  const [mp3Source, setMp3Source] = useState("");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState("");
  const [showAllHistory, setShowAllHistory] = useState(false);

  // Goal customization inline drawer
  const [showGoalCustomize, setShowGoalCustomize] = useState(false);
  const [goalStartInput, setGoalStartInput] = useState(data.goalStartDate ?? "");
  const [targetInputs, setTargetInputs] = useState(data.portionTargets.map(String));
  const [reminderEnabled, setReminderEnabled] = useState(Boolean(data.reminderEnabled));
  const [reminderTime, setReminderTime] = useState(data.reminderTime ?? "06:00");
  const [goalNotice, setGoalNotice] = useState("");

  // Surah Reference Table state
  const [filter, setFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [selectedSurahModal, setSelectedSurahModal] = useState<SurahProgress | null>(null);

  // Backup & Data dialog
  const [backupDialogOpen, setBackupDialogOpen] = useState(false);
  const [backupNotice, setBackupNotice] = useState("");

  const logFormRef = useRef<HTMLElement | null>(null);
  const selectedSurah = getSurah(Number(surahId));

  // Optional gentle in-browser reminder check once per minute when enabled
  useEffect(() => {
    if (!data.reminderEnabled || !data.reminderTime) return;
    let lastNotifiedDate = "";
    const interval = window.setInterval(() => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, "0");
      const mm = String(now.getMinutes()).padStart(2, "0");
      const currentDay = localDateString(now);
      if (`${hh}:${mm}` === data.reminderTime && lastNotifiedDate !== currentDay) {
        lastNotifiedDate = currentDay;
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification("MyWirdy — Daily Quran Reminder", {
            body: "Take a quiet moment for your daily Quran reading.",
          });
        } else {
          setCelebration({
            title: "Daily reading reminder",
            body: "Take a quiet moment for your daily Quran reading when you are ready.",
          });
        }
      }
    }, 30000);
    return () => window.clearInterval(interval);
  }, [data.reminderEnabled, data.reminderTime]);

  const togglePortion = (index: number) => {
    const nextChecked = !todayChecks[index];
    update((current) => {
      const currentChecks = current.portionChecks[today] ?? [false, false, false, false, false];
      const nextChecks = [...currentChecks];
      nextChecks[index] = !nextChecks[index];
      return { ...current, portionChecks: { ...current.portionChecks, [today]: nextChecks } };
    });
    if (nextChecked) {
      const completedAfter = todayChecks.filter(Boolean).length + 1;
      if (completedAfter === PORTION_NAMES.length) {
        setCelebration({
          title: "Today's reading goal complete",
          body: `You completed all ${todayTarget} pages across today's five prayers.`,
        });
      }
    }
  };

  const announceNewEntry = (nextEntries: ReadingEntry[], surahName: string, ayahNum: number) => {
    const beforeMilestones = calculateMilestones(data.readingEntries).milestones;
    const afterMilestones = calculateMilestones(nextEntries).milestones;
    const newlyEarned = afterMilestones.filter(
      (item) => item.earned && !beforeMilestones.find((prev) => prev.id === item.id)?.earned,
    );

    if (newlyEarned.length > 0) {
      const first = newlyEarned[0];
      setCelebration({
        title: `Milestone reached: ${first.label} (+${first.gems} ${first.gems === 1 ? "Gem" : "Gems"})`,
        body: `Saved ${surahName}, Ayah ${ayahNum}. ${first.description}.`,
      });
    } else {
      const message = SAVE_ENCOURAGEMENTS[nextEntries.length % SAVE_ENCOURAGEMENTS.length];
      setCelebration({
        title: `Saved ${surahName}, Ayah ${ayahNum}`,
        body: message,
      });
    }
  };

  const handleSaveReading = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError("");

    const ayahValue = Number(ayah);
    if (!Number.isInteger(ayahValue) || ayahValue < 1 || ayahValue > selectedSurah.verses) {
      setFormError(`Choose an Ayah between 1 and ${selectedSurah.verses} for ${selectedSurah.name}.`);
      return;
    }

    const pageValue = page.trim() ? Number(page) : null;
    if (pageValue !== null && (!Number.isInteger(pageValue) || pageValue < 1 || pageValue > 604)) {
      setFormError("Madinah Mushaf page number must be between 1 and 604.");
      return;
    }

    const cleanYoutubeUrl = youtubeUrl.trim();
    if (cleanYoutubeUrl && !isValidYouTubeUrl(cleanYoutubeUrl)) {
      setFormError("Please enter a valid YouTube link (youtube.com or youtu.be), or leave it blank.");
      return;
    }

    let parsedYoutubeSeconds: number | null = null;
    if (youtubeTimestamp.trim()) {
      parsedYoutubeSeconds = parseTimestampToSeconds(youtubeTimestamp);
      if (parsedYoutubeSeconds === null) {
        setFormError("Enter the YouTube timestamp as MM:SS or HH:MM:SS (for example, 14:25 or 01:12:30).");
        return;
      }
    }

    const parsedMp3Minutes = mp3Minutes.trim() ? Number(mp3Minutes) : null;
    if (parsedMp3Minutes !== null && (Number.isNaN(parsedMp3Minutes) || parsedMp3Minutes < 0 || parsedMp3Minutes > 1440)) {
      setFormError("MP3 minutes listened should be a number between 0 and 1440.");
      return;
    }

    const entry: ReadingEntry = {
      id: newId(),
      surahId: selectedSurah.id,
      ayah: ayahValue,
      page: pageValue,
      date,
      notes: notes.trim(),
      ...(cleanYoutubeUrl ? { youtubeUrl: cleanYoutubeUrl } : {}),
      ...(parsedYoutubeSeconds !== null ? { youtubeSeconds: parsedYoutubeSeconds } : {}),
      ...(mp3Source.trim() ? { mp3Source: mp3Source.trim() } : {}),
      ...(parsedMp3Minutes !== null ? { mp3Minutes: parsedMp3Minutes } : {}),
    };

    const nextEntries = [entry, ...data.readingEntries];
    update((current) => ({ ...current, readingEntries: nextEntries }));
    announceNewEntry(nextEntries, selectedSurah.name, ayahValue);

    setYoutubeUrl("");
    setYoutubeTimestamp("");
    setMp3Minutes("");
    setMp3Source("");
    setNotes("");
  };

  const handleQuickUpdateSurah = (surah: SurahProgress, ayahValue: number, pageValue: number | null) => {
    const entry: ReadingEntry = {
      id: newId(),
      surahId: surah.id,
      ayah: ayahValue,
      page: pageValue,
      date: today,
      notes: "",
    };
    const nextEntries = [entry, ...data.readingEntries];
    update((current) => ({ ...current, readingEntries: nextEntries }));
    announceNewEntry(nextEntries, surah.name, ayahValue);
    setSelectedSurahModal(null);
  };

  const handlePrefillFromSurah = (surah: SurahProgress) => {
    setSurahId(String(surah.id));
    setAyah(String(Math.min(surah.verses, Math.max(1, surah.completed || 1))));
    setPage(String(surah.pageStart));
    setSelectedSurahModal(null);
    logFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleDeleteEntry = (entryId: string) => {
    update((current) => ({
      ...current,
      readingEntries: current.readingEntries.filter((item) => item.id !== entryId),
    }));
  };

  const handleSaveGoal = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const numbers = targetInputs.map(Number);
    if (
      numbers.length !== PORTION_NAMES.length
      || numbers.some((number) => !Number.isInteger(number) || number < 0 || number > 99)
      || numbers.reduce((sum, value) => sum + value, 0) === 0
    ) {
      setGoalNotice("Enter page targets from 0 to 99, with at least 1 page per day.");
      return;
    }

    let notificationNote = "";
    if (reminderEnabled && "Notification" in window && Notification.permission === "default") {
      try {
        const perm = await Notification.requestPermission();
        if (perm !== "granted") {
          notificationNote = " Browser notifications were not enabled; in-app reminders will still appear while open.";
        }
      } catch {
        // Ignore permission errors in restricted contexts
      }
    }

    update((current) => ({
      ...current,
      goalStartDate: goalStartInput || null,
      portionTargets: numbers,
      reminderEnabled,
      reminderTime,
    }));
    setGoalNotice(`Daily reading plan saved.${notificationNote}`);
  };

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `mywirdy-backup-${localDateString()}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setBackupNotice("Backup file downloaded.");
  };

  const importFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isValidWirdyData(parsed)) throw new Error("This file is not a valid MyWirdy backup.");
      if (!window.confirm("Restore this backup and replace the data saved in this browser?")) return;
      const ok = importData(parsed);
      setBackupNotice(ok ? "Backup restored successfully." : "The backup could not be saved.");
      if (ok) {
        setGoalStartInput(parsed.goalStartDate ?? "");
        setTargetInputs(parsed.portionTargets.map(String));
      }
    } catch (err) {
      setBackupNotice(err instanceof Error ? err.message : "Could not read this backup file.");
    } finally {
      event.target.value = "";
    }
  };

  const clearAllData = () => {
    if (!window.confirm("Clear all saved MyWirdy progress, history, and goal settings from this browser?")) return;
    reset();
    setGoalStartInput("");
    setTargetInputs(["4", "4", "4", "4", "4"]);
    setReminderEnabled(false);
    setReminderTime("06:00");
    setCelebration(null);
    setBackupNotice("All saved data has been cleared from this browser.");
  };

  const visibleSurahs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return progress.surahs.filter((surah) => {
      const matchesFilter = filter === "All" || surah.status === filter;
      const matchesSearch = !query
        || `${surah.id} ${surah.name} ${surah.arabic} ${surah.translation}`.toLowerCase().includes(query);
      return matchesFilter && matchesSearch;
    });
  }, [progress.surahs, filter, search]);

  const visibleHistory = showAllHistory ? sortedEntries : sortedEntries.slice(0, 5);
  const formattedToday = new Intl.DateTimeFormat("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());

  return (
    <div className="single-page-app">
      <a className="skip-link" href="#main-content">Skip to main content</a>

      <header className="site-header">
        <div className="container header-inner">
          <a href="#top" className="brand" aria-label="MyWirdy">
            <span className="brand-mark" aria-hidden="true"><MoonStar size={22} /></span>
            <span className="brand-text">
              <strong className="brand-word">my<span>wirdy</span></strong>
              <small className="brand-tagline">Ramadan Quran Tracker</small>
            </span>
          </a>

          <nav className="section-jumps" aria-label="Jump to section">
            <a href="#goal-section" data-testid="jump-goal">Today’s Goal</a>
            <a href="#log-section" data-testid="jump-log">Daily Log</a>
            <a href="#milestones-section" data-testid="jump-milestones">Milestones</a>
            <a href="#surahs-section" data-testid="jump-surahs">114 Surahs</a>
          </nav>

          <button
            type="button"
            className="button button-outline button-compact"
            onClick={() => { setBackupNotice(""); setBackupDialogOpen(true); }}
            data-testid="button-open-backup"
          >
            <Settings size={18} aria-hidden="true" />
            <span>Backup</span>
          </button>
        </div>
      </header>

      <main className="container page-main" id="main-content">
        <div id="top" />

        {error && (
          <div className="alert-banner alert-warning" role="alert">
            <CircleHelp size={20} aria-hidden="true" />
            <span>{error} You can restore a backup using the Backup button above.</span>
          </div>
        )}

        {celebration && (
          <div className="alert-banner alert-celebration" role="status" aria-live="polite" data-testid="banner-celebration">
            <Sparkles size={22} aria-hidden="true" />
            <div className="celebration-copy">
              <strong>{celebration.title}</strong>
              <p>{celebration.body}</p>
            </div>
            <button
              type="button"
              className="dismiss-button"
              onClick={() => setCelebration(null)}
              aria-label="Dismiss message"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* 1. DASHBOARD OVERVIEW & DAILY MOTIVATION */}
        <section className="hero-section" aria-label="Quran progress overview">
          <div className="welcome-header">
            <div>
              <p className="eyebrow">{formattedToday}{planDay ? ` · Ramadan Day ${planDay} of 30` : ""}</p>
              <h1>{getGreeting()}, welcome back</h1>
              <p className="daily-quote" data-testid="text-daily-motivation">
                {DAILY_ENCOURAGEMENTS[dayMessageIndex]}
              </p>
            </div>
            <a href="#log-section" className="button button-primary hero-cta" data-testid="button-jump-to-log">
              <BookOpen size={19} aria-hidden="true" />
              <span>Log today’s reading</span>
            </a>
          </div>

          <div className="overview-grid">
            <article className="card progress-hero-card">
              <div className="hero-card-left">
                <p className="hero-kicker">OVERALL QURAN COMPLETION</p>
                <h2>Every Ayah brings you closer.</h2>
                <div className="hero-metrics">
                  <div className="hero-metric">
                    <strong data-testid="text-ayahs-read">{progress.completedAyahs.toLocaleString()}</strong>
                    <span>of {TOTAL_AYAHS.toLocaleString()} Ayahs</span>
                  </div>
                  <div className="hero-metric">
                    <strong data-testid="text-surahs-completed">{progress.completedSurahs} / 114</strong>
                    <span>Surahs completed</span>
                  </div>
                  <div className="hero-metric">
                    <strong data-testid="text-pages-reached">{progress.pagesCompleted} / 604</strong>
                    <span>Mushaf pages</span>
                  </div>
                </div>
              </div>

              <div
                className="hero-ring-wrap"
                role="progressbar"
                aria-label="Overall Quran completion percentage"
                aria-valuenow={Math.round(progress.percentage)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className="circle-progress" style={{ "--progress": `${progress.percentage}%` } as CSSProperties}>
                  <div className="circle-inner">
                    <strong data-testid="text-overall-percentage">{progress.percentage.toFixed(1)}%</strong>
                    <span>complete</span>
                  </div>
                </div>
              </div>
            </article>

            <div className="stats-stack">
              <article className="card mini-stat-card">
                <div className="mini-stat-top">
                  <span className="icon-badge icon-gold"><Sparkles size={20} aria-hidden="true" /></span>
                  <span>Reading streak</span>
                </div>
                <div className="mini-stat-value" data-testid="text-current-streak">
                  <strong>{streak.current}</strong> <span>{streak.current === 1 ? "day" : "days"}</span>
                </div>
                <p className="mini-stat-sub">Longest streak: {streak.longest} {streak.longest === 1 ? "day" : "days"}</p>
              </article>

              <article className="card mini-stat-card mini-stat-gems">
                <div className="mini-stat-top">
                  <span className="icon-badge icon-green"><Gem size={20} aria-hidden="true" /></span>
                  <span>Gems collected</span>
                </div>
                <div className="mini-stat-value" data-testid="text-gems-count">
                  <strong>{gems}</strong> <span>{gems === 1 ? "gem" : "gems"}</span>
                </div>
                <p className="mini-stat-sub">
                  {milestones.filter((m) => m.earned).length} of {milestones.length} milestones reached
                </p>
              </article>
            </div>
          </div>

          {/* Where you left off across all formats */}
          <div className="resume-strip card" aria-label="Where you left off">
            <div className="resume-cell">
              <span className="resume-label"><BookOpen size={17} aria-hidden="true" /> Last Surah & Ayah</span>
              {lastEntry ? (
                <strong data-testid="text-last-surah">
                  {getSurah(lastEntry.surahId).name}, Ayah {lastEntry.ayah}
                </strong>
              ) : (
                <span className="resume-empty">Not logged yet</span>
              )}
            </div>

            <div className="resume-cell">
              <span className="resume-label"><MoonStar size={17} aria-hidden="true" /> Mushaf Page</span>
              {lastEntry?.page ? (
                <strong data-testid="text-last-page">Page {lastEntry.page} of 604</strong>
              ) : (
                <span className="resume-empty">No page saved</span>
              )}
            </div>

            <div className="resume-cell">
              <span className="resume-label"><Youtube size={17} aria-hidden="true" /> YouTube Timestamp</span>
              {latestYoutubeEntry?.youtubeUrl ? (
                <a
                  href={buildYouTubeTimestampUrl(latestYoutubeEntry.youtubeUrl, latestYoutubeEntry.youtubeSeconds) ?? latestYoutubeEntry.youtubeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="resume-link"
                  data-testid="link-last-youtube"
                >
                  <span>
                    {latestYoutubeEntry.youtubeSeconds != null
                      ? formatSecondsToTimestamp(latestYoutubeEntry.youtubeSeconds)
                      : "Open video"}
                  </span>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </a>
              ) : (
                <span className="resume-empty">None saved</span>
              )}
            </div>

            <div className="resume-cell">
              <span className="resume-label"><AudioLines size={17} aria-hidden="true" /> MP3 Audio</span>
              {latestAudioEntry ? (
                <strong data-testid="text-last-mp3">
                  {latestAudioEntry.mp3Minutes ? `${latestAudioEntry.mp3Minutes} min` : "Saved"}
                  {latestAudioEntry.mp3Source ? ` · ${latestAudioEntry.mp3Source}` : ""}
                </strong>
              ) : (
                <span className="resume-empty">0 min logged</span>
              )}
            </div>
          </div>
        </section>

        {/* 2. TODAY'S READING GOAL & DAILY READING LOG */}
        <div className="workspace-grid">
          {/* Today's 30-Day Ramadan Reading Goal */}
          <section className="card section-card" id="goal-section" aria-labelledby="goal-heading">
            <div className="section-header">
              <div>
                <p className="eyebrow">30-DAY RAMADAN PLAN · 1 JUZ ≈ 20 PAGES / DAY</p>
                <h2 id="goal-heading">Today’s Reading Goal</h2>
              </div>
              {planDay && <span className="pill-badge">Day {planDay} of 30</span>}
            </div>

            <p className="section-lead">
              Read <strong>4 pages after each prayer</strong> to complete 20 pages a day and finish the Quran in 30 days.
            </p>

            {planPhase === "upcoming" && data.goalStartDate && (
              <p className="plan-phase-note">
                Your 30-day plan starts on{" "}
                <strong>
                  {new Intl.DateTimeFormat("en", { month: "long", day: "numeric" }).format(
                    new Date(`${data.goalStartDate}T12:00:00`),
                  )}
                </strong>. You can still check off today’s portions below.
              </p>
            )}

            <div className="daily-progress-box">
              <div className="daily-progress-labels">
                <strong data-testid="text-today-pages">{donePages} / {todayTarget} pages read today</strong>
                <span>{todayTarget > 0 ? Math.round((donePages / todayTarget) * 100) : 0}%</span>
              </div>
              <div
                className="progress-bar-lg"
                role="progressbar"
                aria-label="Today's prayer reading goal"
                aria-valuenow={donePages}
                aria-valuemin={0}
                aria-valuemax={todayTarget}
              >
                <span style={{ width: `${todayTarget ? Math.min(100, (donePages / todayTarget) * 100) : 0}%` }} />
              </div>
              {planPagesDone > 0 && (
                <p className="plan-total-sub">
                  30-day plan total: {planPagesDone} of {planPagesTotal} pages checked off
                </p>
              )}
            </div>

            <div className="prayer-list" role="group" aria-label="Five daily prayer reading portions">
              {PORTION_NAMES.map((name, index) => {
                const isChecked = Boolean(todayChecks[index]);
                return (
                  <button
                    key={name}
                    type="button"
                    className={`prayer-button${isChecked ? " is-checked" : ""}`}
                    onClick={() => togglePortion(index)}
                    aria-pressed={isChecked}
                    data-testid={`button-portion-${name.toLowerCase()}`}
                  >
                    <span className="prayer-checkbox" aria-hidden="true">
                      {isChecked && <Check size={16} strokeWidth={3} />}
                    </span>
                    <span className="prayer-name">{name}</span>
                    <span className="prayer-pages">{portionTargets[index]} pages</span>
                    <span className="prayer-state">{isChecked ? "Completed" : "Mark done"}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              className="customize-toggle"
              onClick={() => setShowGoalCustomize((open) => !open)}
              aria-expanded={showGoalCustomize}
              data-testid="button-toggle-goal-customize"
            >
              <Bell size={17} aria-hidden="true" />
              <span>Customize 30-day plan & daily reminder</span>
              {showGoalCustomize ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>

            {showGoalCustomize && (
              <form className="customize-panel" onSubmit={handleSaveGoal}>
                <label className="field">
                  <span>Ramadan Day 1 start date <em>Optional</em></span>
                  <input
                    type="date"
                    value={goalStartInput}
                    onChange={(event) => setGoalStartInput(event.target.value)}
                    data-testid="input-goal-start-date"
                  />
                </label>

                <div className="prayer-targets-grid">
                  {PORTION_NAMES.map((name, index) => (
                    <label className="field-inline" key={name}>
                      <span>{name}</span>
                      <input
                        type="number"
                        min={0}
                        max={99}
                        value={targetInputs[index] ?? "4"}
                        onChange={(event) =>
                          setTargetInputs((current) =>
                            current.map((val, i) => (i === index ? event.target.value : val)),
                          )
                        }
                        aria-label={`${name} pages target`}
                        data-testid={`input-goal-${name.toLowerCase()}`}
                      />
                    </label>
                  ))}
                </div>

                <div className="reminder-row">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={reminderEnabled}
                      onChange={(event) => setReminderEnabled(event.target.checked)}
                      data-testid="checkbox-reminder-enabled"
                    />
                    <span>Enable daily reading reminder</span>
                  </label>
                  {reminderEnabled && (
                    <input
                      type="time"
                      value={reminderTime}
                      onChange={(event) => setReminderTime(event.target.value)}
                      aria-label="Daily reminder time"
                      className="time-input"
                      data-testid="input-reminder-time"
                    />
                  )}
                </div>

                {goalNotice && <p className="status-text" role="status">{goalNotice}</p>}
                <button type="submit" className="button button-primary" data-testid="button-save-goal">
                  <Check size={18} aria-hidden="true" />
                  <span>Save plan settings</span>
                </button>
              </form>
            )}
          </section>

          {/* Daily Reading Log */}
          <section className="card section-card" id="log-section" ref={logFormRef} aria-labelledby="log-heading">
            <div className="section-header">
              <div>
                <p className="eyebrow">RECORD WHERE YOU LEFT OFF</p>
                <h2 id="log-heading">Daily Reading Log</h2>
              </div>
              <span className="pill-badge">{sortedEntries.length} saved</span>
            </div>

            <form className="log-form" onSubmit={handleSaveReading}>
              <div className="form-row-2">
                <label className="field">
                  <span>Surah <em>Required</em></span>
                  <select
                    value={surahId}
                    onChange={(event) => {
                      const nextId = Number(event.target.value);
                      setSurahId(event.target.value);
                      const existing = progress.surahs.find((s) => s.id === nextId);
                      setAyah(String(existing && existing.completed > 0 ? existing.completed : 1));
                    }}
                    data-testid="select-reading-surah"
                  >
                    {SURAHS.map((surah) => (
                      <option key={surah.id} value={surah.id}>
                        {surah.id}. {surah.name} ({surah.verses} Ayahs)
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Last Ayah Read <em>1–{selectedSurah.verses}</em></span>
                  <input
                    type="number"
                    min={1}
                    max={selectedSurah.verses}
                    value={ayah}
                    onChange={(event) => setAyah(event.target.value)}
                    required
                    data-testid="input-reading-ayah"
                  />
                </label>
              </div>

              <div className="form-row-2">
                <label className="field">
                  <span>Mushaf Page <em>Optional (1–604)</em></span>
                  <input
                    type="number"
                    min={1}
                    max={604}
                    value={page}
                    onChange={(event) => setPage(event.target.value)}
                    placeholder={`e.g. ${selectedSurah.pageStart}`}
                    data-testid="input-reading-page"
                  />
                </label>

                <label className="field">
                  <span>Date <em>Auto-filled</em></span>
                  <input
                    type="date"
                    value={date}
                    max={today}
                    onChange={(event) => setDate(event.target.value)}
                    required
                    data-testid="input-reading-date"
                  />
                </label>
              </div>

              <fieldset className="optional-group">
                <legend>Optional YouTube & MP3 Audio Tracking</legend>
                <div className="form-row-2">
                  <label className="field">
                    <span>YouTube Video URL</span>
                    <input
                      type="url"
                      value={youtubeUrl}
                      onChange={(event) => setYoutubeUrl(event.target.value)}
                      placeholder="https://youtube.com/watch?v=..."
                      data-testid="input-youtube-url"
                    />
                  </label>

                  <label className="field">
                    <span>YouTube Timestamp</span>
                    <input
                      type="text"
                      value={youtubeTimestamp}
                      onChange={(event) => setYoutubeTimestamp(event.target.value)}
                      placeholder="MM:SS or HH:MM:SS"
                      data-testid="input-youtube-timestamp"
                    />
                  </label>
                </div>

                <div className="form-row-2">
                  <label className="field">
                    <span>MP3 Minutes Listened</span>
                    <input
                      type="number"
                      min={0}
                      max={1440}
                      value={mp3Minutes}
                      onChange={(event) => setMp3Minutes(event.target.value)}
                      placeholder="e.g. 25"
                      data-testid="input-mp3-minutes"
                    />
                  </label>

                  <label className="field">
                    <span>Reciter or Audio Name</span>
                    <input
                      type="text"
                      value={mp3Source}
                      onChange={(event) => setMp3Source(event.target.value)}
                      placeholder="e.g. Mishary Alafasy"
                      data-testid="input-mp3-source"
                    />
                  </label>
                </div>
              </fieldset>

              <label className="field">
                <span>Personal Note <em>Optional</em></span>
                <input
                  type="text"
                  maxLength={300}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="A quick reflection or reminder for tomorrow..."
                  data-testid="input-reading-notes"
                />
              </label>

              {formError && (
                <p className="error-text" role="alert" data-testid="error-reading-form">
                  {formError}
                </p>
              )}

              <button type="submit" className="button button-primary button-lg" data-testid="button-save-reading">
                <Check size={20} aria-hidden="true" />
                <span>Save Progress</span>
              </button>
            </form>

            {/* Recent Log History */}
            <div className="recent-log-block">
              <div className="recent-log-header">
                <h3>Recent Reading Log</h3>
                {sortedEntries.length > 5 && (
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => setShowAllHistory((open) => !open)}
                  >
                    {showAllHistory ? "Show fewer" : `Show all (${sortedEntries.length})`}
                  </button>
                )}
              </div>

              {visibleHistory.length === 0 ? (
                <p className="empty-box">
                  Your saved reading sessions will appear here, organized automatically by date.
                </p>
              ) : (
                <ul className="log-history-list">
                  {visibleHistory.map((entry) => {
                    const surah = getSurah(entry.surahId);
                    const ytLink = entry.youtubeUrl
                      ? buildYouTubeTimestampUrl(entry.youtubeUrl, entry.youtubeSeconds)
                      : null;
                    return (
                      <li key={entry.id} className="log-history-item" data-testid={`history-entry-${entry.id}`}>
                        <div className="log-item-main">
                          <div className="log-item-top">
                            <span className="log-date">
                              {new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(
                                new Date(`${entry.date}T12:00:00`),
                              )}
                            </span>
                            <strong>{surah.name} · Ayah {entry.ayah}</strong>
                            {entry.page && <span className="log-chip">Page {entry.page}</span>}
                          </div>
                          <div className="log-item-extras">
                            {ytLink && (
                              <a href={ytLink} target="_blank" rel="noreferrer" className="log-link-chip">
                                <Youtube size={15} aria-hidden="true" />
                                <span>
                                  YouTube {entry.youtubeSeconds != null ? `at ${formatSecondsToTimestamp(entry.youtubeSeconds)}` : "video"}
                                </span>
                                <ArrowUpRight size={14} aria-hidden="true" />
                              </a>
                            )}
                            {((entry.mp3Minutes ?? 0) > 0 || entry.mp3Source) && (
                              <span className="log-chip log-chip-audio">
                                <Clock3 size={14} aria-hidden="true" />
                                {entry.mp3Minutes ? `${entry.mp3Minutes} min audio` : "Audio"}
                                {entry.mp3Source ? ` · ${entry.mp3Source}` : ""}
                              </span>
                            )}
                          </div>
                          {entry.notes && <p className="log-item-note">{entry.notes}</p>}
                        </div>
                        <button
                          type="button"
                          className="icon-delete"
                          onClick={() => handleDeleteEntry(entry.id)}
                          aria-label={`Delete log entry for ${surah.name} Ayah ${entry.ayah}`}
                          data-testid={`button-delete-entry-${entry.id}`}
                        >
                          <Trash2 size={18} aria-hidden="true" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        </div>

        {/* 3. MILESTONES & GEMS */}
        <section className="card section-card" id="milestones-section" aria-labelledby="milestones-heading">
          <div className="section-header">
            <div>
              <p className="eyebrow">CELEBRATE YOUR CONSISTENCY</p>
              <h2 id="milestones-heading">Milestones & Gems</h2>
            </div>
            <span className="pill-badge pill-gold">
              <Gem size={16} aria-hidden="true" /> {gems} {gems === 1 ? "Gem" : "Gems"} earned
            </span>
          </div>

          <div className="milestones-grid">
            {milestones.map((milestone) => (
              <article
                key={milestone.id}
                className={`milestone-card${milestone.earned ? " is-earned" : ""}`}
                data-testid={`milestone-${milestone.id}`}
              >
                <div className="milestone-card-top">
                  <span className="milestone-icon" aria-hidden="true">
                    {milestone.earned ? <CheckCircle2 size={20} /> : <Gem size={20} />}
                  </span>
                  <span className="milestone-gem-badge">
                    {milestone.gems} {milestone.gems === 1 ? "Gem" : "Gems"}
                  </span>
                </div>
                <h3>{milestone.label}</h3>
                <p>{milestone.description}</p>
                <span className="milestone-status">
                  {milestone.earned ? "Unlocked" : "Upcoming"}
                </span>
              </article>
            ))}
          </div>

          <p className="gentle-footer-note">
            <Heart size={18} aria-hidden="true" />
            <span>Gems are symbolic milestones for your personal journey. Missing a day never erases your saved Quran progress.</span>
          </p>
        </section>

        {/* 4. SURAH REFERENCE TABLE (ALL 114 SURAHS) */}
        <section className="card section-card" id="surahs-section" aria-labelledby="surahs-heading">
          <div className="section-header">
            <div>
              <p className="eyebrow">SURAH REFERENCE TABLE · ALL 114 SURAHS</p>
              <h2 id="surahs-heading">Surah Progress</h2>
            </div>
            <span className="pill-badge">
              {progress.completedSurahs} / 114 completed
            </span>
          </div>

          <div className="surah-toolbar">
            <label className="search-box">
              <Search size={19} aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by Surah name, number, or Arabic..."
                aria-label="Search all 114 Surahs"
                data-testid="input-search-surah"
              />
            </label>

            <div className="filter-group" role="group" aria-label="Filter Surahs by status">
              {["All", "In progress", "Completed", "Not started"].map((option) => {
                const count = option === "All"
                  ? 114
                  : progress.surahs.filter((s) => s.status === option).length;
                return (
                  <button
                    key={option}
                    type="button"
                    className={`filter-button${filter === option ? " is-active" : ""}`}
                    onClick={() => setFilter(option)}
                    aria-pressed={filter === option}
                    data-testid={`filter-${option.toLowerCase().replaceAll(" ", "-")}`}
                  >
                    {option} <span>({count})</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="surah-table-wrap">
            {visibleSurahs.length === 0 ? (
              <p className="empty-box">No Surahs match your search. Try another name or filter.</p>
            ) : (
              <div className="surah-rows" role="list" aria-label="114 Surahs progress list">
                {visibleSurahs.map((surah) => (
                  <button
                    key={surah.id}
                    type="button"
                    role="listitem"
                    className="surah-row-card"
                    onClick={() => setSelectedSurahModal(surah)}
                    data-testid={`button-surah-row-${surah.id}`}
                  >
                    <span className="surah-num">{surah.id}</span>
                    <span className="surah-titles">
                      <strong>{surah.name}</strong>
                      <small>{surah.completed} / {surah.verses} Ayahs · Pages {surah.pageStart}–{surah.pageEnd}</small>
                    </span>
                    <span className="surah-arabic" lang="ar" dir="rtl">{surah.arabic}</span>
                    <span
                      className="surah-bar-col"
                      role="progressbar"
                      aria-label={`${surah.name} completion`}
                      aria-valuenow={surah.completed}
                      aria-valuemin={0}
                      aria-valuemax={surah.verses}
                    >
                      <span className="surah-track"><i style={{ width: `${surah.percentage}%` }} /></span>
                      <span className="surah-pct">{Math.round(surah.percentage)}%</span>
                    </span>
                    <span className={`status-pill status-${surah.status.toLowerCase().replaceAll(" ", "-")}`}>
                      {surah.status}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        <footer className="site-footer">
          <div className="footer-privacy">
            <LockKeyhole size={18} aria-hidden="true" />
            <span>
              <strong>Private & local-first:</strong> Your progress stays in this browser only.{" "}
              <button
                type="button"
                className="inline-link-btn"
                onClick={() => { setBackupNotice(""); setBackupDialogOpen(true); }}
              >
                Export or restore a backup
              </button>
            </span>
          </div>
          <p className="footer-source">
            Surah metadata, Ayah counts, Madinah Mushaf pages, and Juz boundaries from{" "}
            <a href="https://quran.com" target="_blank" rel="noreferrer">Quran.com</a>.
          </p>
        </footer>
      </main>

      {/* Quick Surah Update Dialog */}
      <Dialog open={Boolean(selectedSurahModal)} onOpenChange={(open) => { if (!open) setSelectedSurahModal(null); }}>
        {selectedSurahModal && (
          <SurahQuickDialog
            surah={selectedSurahModal}
            onSave={(ayahValue, pageValue) => handleQuickUpdateSurah(selectedSurahModal, ayahValue, pageValue)}
            onUseInForm={() => handlePrefillFromSurah(selectedSurahModal)}
          />
        )}
      </Dialog>

      {/* Backup & Data Dialog */}
      <Dialog open={backupDialogOpen} onOpenChange={setBackupDialogOpen}>
        <DialogContent className="modal-card" data-testid="dialog-backup">
          <DialogTitle className="modal-title">Backup & Local Data</DialogTitle>
          <DialogDescription className="modal-desc">
            Your reading progress is stored privately in this browser. Download a JSON backup anytime to keep a copy or move to another device.
          </DialogDescription>

          <div className="backup-info-box">
            <ShieldCheck size={20} aria-hidden="true" />
            <span>No account required. Your personal notes and reading activity are never uploaded.</span>
          </div>

          <div className="modal-actions-stack">
            <button type="button" className="button button-primary" onClick={exportBackup} data-testid="button-export-backup">
              <Download size={18} aria-hidden="true" />
              <span>Download Backup (.json)</span>
            </button>

            <label className="button button-outline file-upload-btn">
              <Upload size={18} aria-hidden="true" />
              <span>Restore from Backup</span>
              <input
                type="file"
                accept="application/json,.json"
                onChange={importFile}
                aria-label="Choose a MyWirdy backup JSON file"
                data-testid="input-import-backup"
              />
            </label>
          </div>

          {backupNotice && (
            <p className="status-text" role="status" data-testid="status-backup">{backupNotice}</p>
          )}

          <div className="modal-danger">
            <div>
              <strong>Clear browser data</strong>
              <p>Removes all saved reading entries and goal progress from this browser.</p>
            </div>
            <button
              type="button"
              className="button button-danger"
              onClick={clearAllData}
              data-testid="button-clear-data"
            >
              <Trash2 size={17} aria-hidden="true" />
              <span>Clear all</span>
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SurahQuickDialog({
  surah,
  onSave,
  onUseInForm,
}: {
  surah: SurahProgress;
  onSave: (ayah: number, page: number | null) => void;
  onUseInForm: () => void;
}) {
  const [ayah, setAyah] = useState(String(Math.max(1, surah.completed)));
  const [page, setPage] = useState(String(surah.pageStart));

  return (
    <DialogContent className="modal-card" data-testid="dialog-surah-details">
      <p className="eyebrow">SURAH {surah.id} OF 114</p>
      <div className="modal-surah-head">
        <DialogTitle className="modal-title">{surah.name}</DialogTitle>
        <span className="modal-arabic" lang="ar" dir="rtl">{surah.arabic}</span>
      </div>
      <DialogDescription className="modal-desc">
        {surah.translation} · {surah.verses} Ayahs · Madinah Mushaf pages {surah.pageStart}–{surah.pageEnd}
      </DialogDescription>

      <div className="modal-progress-row">
        <div className="progress-bar-lg">
          <span style={{ width: `${surah.percentage}%` }} />
        </div>
        <strong>{Math.round(surah.percentage)}%</strong>
      </div>
      <p className="modal-sub-copy">{surah.completed} Ayahs read · {surah.remaining} remaining</p>

      <form
        className="log-form"
        onSubmit={(event) => {
          event.preventDefault();
          const ayahNum = Number(ayah);
          const pageNum = page.trim() ? Number(page) : null;
          if (
            Number.isInteger(ayahNum)
            && ayahNum >= 1
            && ayahNum <= surah.verses
            && (pageNum === null || (Number.isInteger(pageNum) && pageNum >= 1 && pageNum <= 604))
          ) {
            onSave(ayahNum, pageNum);
          }
        }}
      >
        <div className="form-row-2">
          <label className="field">
            <span>Last Ayah Read</span>
            <input
              type="number"
              min={1}
              max={surah.verses}
              value={ayah}
              onChange={(event) => setAyah(event.target.value)}
              required
              data-testid="input-dialog-ayah"
            />
          </label>
          <label className="field">
            <span>Mushaf Page <em>Optional</em></span>
            <input
              type="number"
              min={1}
              max={604}
              value={page}
              onChange={(event) => setPage(event.target.value)}
              data-testid="input-dialog-page"
            />
          </label>
        </div>

        <div className="modal-actions-row">
          <button type="submit" className="button button-primary" data-testid="button-save-surah-progress">
            <Check size={18} aria-hidden="true" />
            <span>Save progress</span>
          </button>
          <button type="button" className="button button-outline" onClick={onUseInForm} data-testid="button-use-in-log">
            <ArrowDownToLine size={17} aria-hidden="true" />
            <span>Add with YouTube / MP3</span>
          </button>
        </div>
      </form>
    </DialogContent>
  );
}

export default App;
