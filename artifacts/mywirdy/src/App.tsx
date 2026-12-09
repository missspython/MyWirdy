import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  AudioLines,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Clock3,
  Gem,
  Headphones,
  Heart,
  Home,
  ListFilter,
  LoaderCircle,
  LockKeyhole,
  Menu,
  MoonStar,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Youtube,
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { Link, Route, Switch, Router as WouterRouter, useLocation } from "wouter";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  calculateMilestones,
  EMPTY_DATA,
  getGoalPagesCompleted,
  getGoalTotalPages,
  getOverallProgress,
  getPlanDay,
  getPlanPhase,
  getPortionTargets,
  getStreaks,
  getSurah,
  isValidWirdyData,
  localDateString,
  newId,
  PORTION_NAMES,
  SURAHS,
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
        error: "Saved MyWirdy data has an unsupported format. Your existing browser data has not been changed.",
      };
    }
    return { data: parsed, error: null };
  } catch {
    return {
      data: EMPTY_DATA,
      error: "MyWirdy could not read saved browser data. Your existing data has not been changed.",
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

const navigation = [
  { href: "/", label: "Home", icon: Home },
  { href: "/tracker", label: "Reading tracker", icon: BookOpen },
  { href: "/quran", label: "Quran progress", icon: Activity },
  { href: "/bookmarks", label: "Audio bookmarks", icon: Headphones },
  { href: "/achievements", label: "Achievements", icon: Gem },
];

function AppShell({ data, error, update, reset, importData }: ReturnType<typeof useWirdyData>) {
  const [location] = useLocation();
  const activeLabel = navigation.find((item) => item.href === location)?.label ?? "Settings";

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <aside className="sidebar">
        <Link href="/" className="brand" aria-label="MyWirdy home">
          <span className="brand-mark" aria-hidden="true"><MoonStar size={22} /></span>
          <span className="brand-word">my<span>wirdy</span></span>
        </Link>
        <p className="nav-caption">YOUR JOURNEY</p>
        <nav className="primary-nav" aria-label="Main navigation">
          {navigation.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`nav-link${location === href ? " active" : ""}`}
              aria-current={location === href ? "page" : undefined}
              data-testid={`link-nav-${href === "/" ? "home" : href.slice(1)}`}
            >
              <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
              <span>{label}</span>
              {label === "Audio bookmarks" && data.audioBookmarks.length > 0 && (
                <span className="nav-count">{data.audioBookmarks.length}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-note">
            <span className="privacy-icon"><LockKeyhole size={15} /></span>
            <div><strong>Your space, always private</strong><span>Saved only on this device</span></div>
          </div>
          <Link href="/settings" className={`nav-link settings-link${location === "/settings" ? " active" : ""}`} data-testid="link-nav-settings">
            <Settings size={19} strokeWidth={1.8} aria-hidden="true" />
            <span>Settings & backup</span>
          </Link>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="mobile-brand">
            <Link href="/" className="brand" aria-label="MyWirdy home">
              <span className="brand-mark" aria-hidden="true"><MoonStar size={20} /></span>
              <span className="brand-word">my<span>wirdy</span></span>
            </Link>
          </div>
          <div className="breadcrumbs"><span>MyWirdy</span><span className="crumb-slash">/</span><strong>{activeLabel}</strong></div>
          <span className="topbar-note"><span className="live-dot" /> A little progress, every day</span>
          <Link href="/settings" className="topbar-settings" aria-label="Open settings" data-testid="link-settings-top"><Settings size={19} /></Link>
        </header>

        {error && <div className="storage-warning" role="alert"><CircleHelp size={18} /><span>{error} You can restore a backup from Settings.</span></div>}

        <main className="page-content" id="main-content">
          <Switch>
            <Route path="/"><HomePage data={data} update={update} /></Route>
            <Route path="/tracker"><TrackerPage data={data} update={update} /></Route>
            <Route path="/quran"><QuranPage data={data} update={update} /></Route>
            <Route path="/bookmarks"><BookmarksPage data={data} update={update} /></Route>
            <Route path="/achievements"><AchievementsPage data={data} /></Route>
            <Route path="/settings"><SettingsPage data={data} update={update} reset={reset} importData={importData} /></Route>
            <Route><NotFound /></Route>
          </Switch>
        </main>
      </div>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        {navigation.map(({ href, label, icon: Icon }) => {
          const compactLabel = label === "Reading tracker" ? "Read" : label === "Quran progress" ? "Progress" : label === "Audio bookmarks" ? "Audio" : label;
          return (
            <Link
              key={href}
              href={href}
              className={`mobile-nav-link${location === href ? " active" : ""}`}
              aria-current={location === href ? "page" : undefined}
              data-testid={`mobile-nav-${href === "/" ? "home" : href.slice(1)}`}
            >
              <Icon size={19} aria-hidden="true" />
              <span>{compactLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function App() {
  const state = useWirdyData();
  return (
    <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
      <AppShell {...state} />
    </WouterRouter>
  );
}

function PageHeading({ eyebrow, title, subtitle, action }: { eyebrow: string; title: string; subtitle: string; action?: ReactNode }) {
  return (
    <div className="page-heading">
      <div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="page-subtitle">{subtitle}</p></div>
      {action}
    </div>
  );
}

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

const encouragements = [
  "A little progress is still progress. Keep going.",
  "Welcome back. Continue from where you left off.",
  "One step at a time, one Ayah at a time.",
  "Your consistency matters. Keep building your daily wird.",
  "Every return to the page is a good place to begin.",
];

function HomePage({ data, update }: { data: WirdyData; update: (change: (data: WirdyData) => WirdyData) => void }) {
  const progress = useMemo(() => getOverallProgress(data.readingEntries), [data.readingEntries]);
  const activityDates = Object.entries(data.portionChecks).filter(([, checks]) => checks.some(Boolean)).map(([date]) => date);
  const streak = useMemo(() => getStreaks(data.readingEntries, activityDates), [data.readingEntries, data.portionChecks]);
  const { gems } = useMemo(() => calculateMilestones(data.readingEntries), [data.readingEntries]);
  const lastEntry = [...data.readingEntries].sort((a, b) => b.date.localeCompare(a.date))[0];
  const planDay = getPlanDay(data.goalStartDate);
  const planPhase = getPlanPhase(data.goalStartDate);
  const portionTargets = getPortionTargets(data.portionTargets, planDay);
  const today = localDateString();
  const checks = data.portionChecks[today] ?? [false, false, false, false, false];
  const todayTarget = portionTargets.reduce((sum, pages) => sum + pages, 0);
  const donePages = checks.reduce((sum, checked, index) => sum + (checked ? portionTargets[index] : 0), 0);
  const planPagesDone = getGoalPagesCompleted(data);
  const planPagesTotal = getGoalTotalPages(data);
  const messageIndex = Math.floor(Date.now() / 86400000) % encouragements.length;

  const togglePortion = (index: number) => update((current) => {
    const currentChecks = current.portionChecks[today] ?? [false, false, false, false, false];
    const nextChecks = [...currentChecks];
    nextChecks[index] = !nextChecks[index];
    return { ...current, portionChecks: { ...current.portionChecks, [today]: nextChecks } };
  });

  return (
    <>
      <section className="welcome-row">
        <div>
          <p className="eyebrow">{new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric" }).format(new Date())}</p>
          <h1>{getGreeting()}, welcome back</h1>
          <p className="welcome-copy">{encouragements[messageIndex]}</p>
        </div>
        <div className="welcome-ornament" aria-hidden="true"><span className="ornament-star">✳</span><span className="ornament-ring" /><span className="ornament-dot" /></div>
      </section>

      <section className="hero-grid" aria-label="Quran progress overview">
        <article className="progress-hero card">
          <div className="hero-content">
            <div className="card-kicker"><span className="kicker-icon"><BookOpen size={16} /></span> YOUR QURAN JOURNEY</div>
            <h2>Every Ayah brings<br />you closer.</h2>
            <p className="hero-description">Your journey, one verse at a time. Pick up wherever you are.</p>
            <div className="hero-stats">
              <div><strong>{progress.completedAyahs.toLocaleString()}</strong><span>Ayahs read</span></div>
              <i />
              <div><strong>{progress.completedSurahs}<span className="stat-out-of"> / 114</span></strong><span>Surahs complete</span></div>
            </div>
            <Link href={lastEntry ? "/tracker" : "/tracker"} className="button button-light" data-testid="button-continue-reading">
              {lastEntry ? "Continue reading" : "Start your journey"} <ArrowRight size={17} />
            </Link>
          </div>
          <div className="hero-progress" aria-label={`${progress.percentage.toFixed(1)} percent of the Quran completed`}>
            <div className="circle-progress" style={{ "--progress": `${progress.percentage}%` } as CSSProperties}>
              <div className="circle-inner"><strong>{progress.percentage.toFixed(1)}<small>%</small></strong><span>complete</span></div>
            </div>
            <span className="circle-label">{progress.remainingAyahs.toLocaleString()} Ayahs to go</span>
            <span className="hero-decoration hero-decoration-one" />
            <span className="hero-decoration hero-decoration-two" />
          </div>
          <span className="hero-leaf leaf-one" aria-hidden="true">✳</span>
          <span className="hero-leaf leaf-two" aria-hidden="true">✳</span>
        </article>

        <div className="side-stats">
          <article className="streak-card card">
            <div className="mini-card-heading"><span className="streak-icon"><Sparkles size={17} /></span><span>Reading streak</span><span className="mini-card-more">TODAY</span></div>
            <div className="streak-number">{streak.current}<span> days</span></div>
            <p>{streak.current > 0 ? "You showed up for your journey." : "Your next reading can start a streak."}</p>
            <div className="streak-footer"><span>Longest streak</span><strong>{streak.longest} days</strong></div>
          </article>
          <article className="gems-card card">
            <div className="mini-card-heading"><span className="gem-icon"><Gem size={17} /></span><span>Gems collected</span></div>
            <div className="gems-count">{gems}<span> gems</span></div>
            <div className="gem-shapes" aria-hidden="true"><Gem size={37} /><Gem size={22} /><Gem size={14} /></div>
            <p>Little reminders of how far you have come.</p>
          </article>
        </div>
      </section>

      <section className="dashboard-lower">
        <article className="daily-card card">
          <div className="section-title-row">
            <div><p className="eyebrow">YOUR DAILY WIRD</p><h2>Today’s reading</h2></div>
            {planDay && <span className="day-pill">Day {planDay} of 30</span>}
          </div>
          {planDay === null && planPhase === "not-configured" ? (
            <div className="goal-setup-inline">
              <div className="goal-setup-mark"><MoonStar size={22} /></div>
              <div><strong>Set a date to begin your 30-day plan</strong><p>Your daily portions will be ready when you are.</p></div>
              <Link href="/settings" className="text-action" data-testid="link-configure-goal">Set up <ArrowRight size={15} /></Link>
            </div>
          ) : planDay === null ? (
            <div className="goal-setup-inline">
              <div className="goal-setup-mark">{planPhase === "upcoming" ? <MoonStar size={22} /> : <CheckCircle2 size={22} />}</div>
              <div><strong>{planPhase === "upcoming" ? `Your plan begins ${new Intl.DateTimeFormat("en", { month: "long", day: "numeric" }).format(new Date(`${data.goalStartDate}T12:00:00`))}` : "Your 30-day plan has ended"}</strong><p>{planPagesDone} of {planPagesTotal} plan pages completed. Your progress stays saved.</p></div>
              <Link href="/settings" className="text-action" data-testid="link-edit-goal">Edit plan <ArrowRight size={15} /></Link>
            </div>
          ) : (
            <>
              <div className="daily-summary"><div><strong>{donePages}<span> / {todayTarget}</span></strong><span>pages completed today</span></div><div className="daily-progress" role="progressbar" aria-label="Today's page goal" aria-valuenow={donePages} aria-valuemin={0} aria-valuemax={todayTarget}><span style={{ width: `${todayTarget ? Math.min(100, donePages / todayTarget * 100) : 0}%` }} /></div></div>
              <div className="plan-progress-summary">
                <div><span>30-day plan</span><strong>{planPagesDone} <small>of {planPagesTotal} pages</small></strong></div>
                <div className="daily-progress" role="progressbar" aria-label="30-day reading plan pages completed" aria-valuenow={planPagesDone} aria-valuemin={0} aria-valuemax={planPagesTotal}><span style={{ width: `${planPagesTotal ? Math.min(100, planPagesDone / planPagesTotal * 100) : 0}%` }} /></div>
              </div>
              <div className="portion-list">
                {PORTION_NAMES.map((name, index) => (
                  <button key={name} className={`portion-row${checks[index] ? " is-checked" : ""}`} onClick={() => togglePortion(index)} aria-pressed={Boolean(checks[index])} data-testid={`button-portion-${name.toLowerCase()}`}>
                    <span className="portion-check">{checks[index] && <Check size={13} />}</span>
                    <span className="portion-name">{name}</span><span className="portion-time">{portionTargets[index]} pages</span>
                    <span className="portion-complete">{checks[index] ? "Done" : "Mark done"}</span>
                  </button>
                ))}
              </div>
              <p className="schedule-note"><CircleHelp size={14} /> Your plan is a page target, not a Juz boundary.</p>
            </>
          )}
        </article>

        <article className="resume-card card">
          <div className="section-title-row">
            <div><p className="eyebrow">PICK UP WHERE YOU LEFT OFF</p><h2>Last position</h2></div>
            <span className="resume-book-icon"><BookOpen size={19} /></span>
          </div>
          {lastEntry ? (
            <>
              <div className="resume-surah"><span className="resume-number">{String(lastEntry.surahId).padStart(2, "0")}</span><div><strong>{getSurah(lastEntry.surahId).name}</strong><span>Ayah {lastEntry.ayah}{lastEntry.page ? ` · Page ${lastEntry.page}` : ""}</span></div><span className="arabic-small" lang="ar" dir="rtl">{getSurah(lastEntry.surahId).arabic}</span></div>
              <p className="resume-date">Saved {new Intl.DateTimeFormat("en", { month: "long", day: "numeric" }).format(new Date(`${lastEntry.date}T12:00:00`))}</p>
              <Link href="/tracker" className="button button-outline button-full" data-testid="button-update-position">Update reading position <ArrowRight size={16} /></Link>
            </>
          ) : (
            <div className="empty-resume"><BookOpen size={25} /><p>Your saved reading position will appear here.</p><Link href="/tracker" className="text-action" data-testid="link-add-reading">Add your first entry <ArrowRight size={15} /></Link></div>
          )}
          {progress.pagesCompleted > 0 && <div className="pages-read-note"><span>{progress.pagesCompleted}</span> of 604 Mushaf pages reached</div>}
        </article>
      </section>

      <section className="surah-preview card">
        <div className="section-title-row"><div><p className="eyebrow">A CLOSER LOOK</p><h2>Surah progress</h2></div><Link className="text-action" href="/quran" data-testid="link-view-all-surahs">View all 114 <ArrowRight size={15} /></Link></div>
        {progress.surahs.filter((surah) => surah.completed > 0).length === 0 ? (
          <div className="surah-empty">Your progress across each Surah will show here as you read.</div>
        ) : (
          <div className="surah-preview-list">
            {progress.surahs.filter((surah) => surah.completed > 0).slice(0, 3).map((surah) => <SurahProgressRow key={surah.id} surah={surah} />)}
          </div>
        )}
      </section>
      <p className="local-data-footnote"><ShieldCheck size={15} /> Your reading activity stays in this browser. <Link href="/settings">Back up your data</Link></p>
    </>
  );
}

type SurahProgress = ReturnType<typeof getOverallProgress>["surahs"][number];

function SurahProgressRow({ surah, onSelect }: { surah: SurahProgress; onSelect?: (surah: SurahProgress) => void }) {
  const content = (
    <>
      <span className="surah-index">{String(surah.id).padStart(2, "0")}</span>
      <span className="surah-row-name"><strong>{surah.name}</strong><span>{surah.completed} of {surah.verses} Ayahs</span></span>
      <span className="surah-row-arabic" lang="ar" dir="rtl">{surah.arabic}</span>
      <span className="surah-row-progress" role="progressbar" aria-label={`${surah.name} progress`} aria-valuenow={surah.completed} aria-valuemin={0} aria-valuemax={surah.verses}>
        <span className="progress-track"><i style={{ width: `${surah.percentage}%` }} /></span>
        <span className="surah-percent">{Math.round(surah.percentage)}%</span>
      </span>
      <span className={`status-tag ${surah.status === "Completed" ? "status-complete" : "status-progress"}`}>{surah.status}</span>
    </>
  );
  if (onSelect) {
    return <button className="surah-row surah-row-button" onClick={() => onSelect(surah)} data-testid={`button-surah-row-${surah.id}`}>{content}</button>;
  }
  return <div className="surah-row">{content}</div>;
}

function TrackerPage({ data, update }: { data: WirdyData; update: (change: (data: WirdyData) => WirdyData) => void }) {
  const lastEntry = [...data.readingEntries].sort((a, b) => b.date.localeCompare(a.date))[0];
  const [surahId, setSurahId] = useState(String(lastEntry?.surahId ?? 1));
  const [ayah, setAyah] = useState(String(lastEntry?.ayah ?? 1));
  const [page, setPage] = useState(lastEntry?.page ? String(lastEntry.page) : "");
  const [date, setDate] = useState(localDateString());
  const [notes, setNotes] = useState("");
  const [notice, setNotice] = useState("");
  const selectedSurah = getSurah(Number(surahId));
  const history = [...data.readingEntries].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  const saveEntry = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const ayahValue = Number(ayah);
    const pageValue = page ? Number(page) : null;
    if (!Number.isInteger(ayahValue) || ayahValue < 1 || ayahValue > selectedSurah.verses) {
      setNotice(`Choose an Ayah from 1 to ${selectedSurah.verses}.`);
      return;
    }
    if (pageValue !== null && (!Number.isInteger(pageValue) || pageValue < 1 || pageValue > 604)) {
      setNotice("Madinah Mushaf page must be between 1 and 604.");
      return;
    }
    const entry: ReadingEntry = { id: newId(), surahId: selectedSurah.id, ayah: ayahValue, page: pageValue, date, notes: notes.trim() };
    update((current) => ({ ...current, readingEntries: [entry, ...current.readingEntries] }));
    setNotice("Your reading position is saved on this device.");
    setNotes("");
  };

  return (
    <>
      <PageHeading eyebrow="YOUR READING SPACE" title="Reading tracker" subtitle="Save your place in the Mushaf and return to it whenever you’re ready." />
      <div className="tracker-layout">
        <section className="form-card card">
          <div className="form-card-heading"><div className="form-icon"><BookOpen size={20} /></div><div><h2>Save a reading position</h2><p>Your Surah and Ayah are the main reference. Page number is optional.</p></div></div>
          <form className="reading-form" onSubmit={saveEntry}>
            <div className="field-grid">
              <label className="field"><span>Surah <i>Required</i></span><select value={surahId} onChange={(event) => { setSurahId(event.target.value); setAyah("1"); }} data-testid="select-reading-surah">{SURAHS.map((surah) => <option key={surah.id} value={surah.id}>{String(surah.id).padStart(3, "0")} · {surah.name} ({surah.verses})</option>)}</select></label>
              <label className="field"><span>Last Ayah read <i>Required</i></span><div className="input-with-suffix"><input type="number" min="1" max={selectedSurah.verses} value={ayah} onChange={(event) => setAyah(event.target.value)} required data-testid="input-reading-ayah" /><span>of {selectedSurah.verses}</span></div></label>
              <label className="field"><span>Madinah Mushaf page <i>Optional</i></span><div className="input-with-suffix"><input type="number" min="1" max="604" value={page} onChange={(event) => setPage(event.target.value)} placeholder="1–604" data-testid="input-reading-page" /><span>/ 604</span></div></label>
              <label className="field"><span>Date <i>Required</i></span><input type="date" value={date} max={localDateString()} onChange={(event) => setDate(event.target.value)} required data-testid="input-reading-date" /></label>
            </div>
            <label className="field"><span>Personal note <i>Optional</i></span><textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} maxLength={400} placeholder="A thought to return to, or a reminder for next time…" data-testid="input-reading-notes" /></label>
            {notice && <p className="form-notice" role="status" data-testid="status-reading-save">{notice}</p>}
            <button className="button button-primary" type="submit" data-testid="button-save-reading"><Check size={17} /> Save reading position</button>
          </form>
        </section>
        <aside className="tracker-tip card">
          <span className="tip-icon"><Heart size={18} /></span><p className="eyebrow">A GENTLE REMINDER</p><h3>Start from where you are.</h3><p>Every saved session adds to your history. Your progress is counted only up to the furthest Ayah reached in each Surah, so updating a position never counts an Ayah twice.</p>
          <div className="tip-divider" /><div className="tip-private"><LockKeyhole size={16} /><span>Only saved on this device</span></div>
        </aside>
      </div>

      <section className="history-section card">
        <div className="section-title-row"><div><p className="eyebrow">YOUR RECENT SESSIONS</p><h2>Reading history</h2></div><span className="history-count">{history.length} {history.length === 1 ? "entry" : "entries"}</span></div>
        {history.length === 0 ? <div className="empty-state"><BookOpen size={25} /><strong>Your reading history will appear here.</strong><span>Save a reading position above to get started.</span></div> : (
          <div className="history-list">
            {history.map((entry) => <ReadingHistoryItem key={entry.id} entry={entry} />)}
          </div>
        )}
      </section>
    </>
  );
}

function ReadingHistoryItem({ entry }: { entry: ReadingEntry }) {
  const surah = getSurah(entry.surahId);
  return (
    <article className="history-item" data-testid={`history-entry-${entry.id}`}>
      <span className="history-date">{new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(`${entry.date}T12:00:00`))}</span>
      <span className="history-surah-number">{String(entry.surahId).padStart(2, "0")}</span>
      <div className="history-info"><strong>{surah.name}</strong><span>Last read: Ayah {entry.ayah}{entry.page ? ` · Page ${entry.page}` : ""}</span>{entry.notes && <p>{entry.notes}</p>}</div>
      <span className="history-arabic" lang="ar" dir="rtl">{surah.arabic}</span>
    </article>
  );
}

function QuranPage({ data, update }: { data: WirdyData; update: (change: (data: WirdyData) => WirdyData) => void }) {
  const progress = useMemo(() => getOverallProgress(data.readingEntries), [data.readingEntries]);
  const [filter, setFilter] = useState("All Surahs");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<SurahProgress | null>(null);
  const visibleSurahs = progress.surahs.filter((surah) => {
    const matchesFilter = filter === "All Surahs" || surah.status === filter;
    const matchesSearch = `${surah.id} ${surah.name} ${surah.arabic}`.toLowerCase().includes(search.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  return (
    <>
      <PageHeading eyebrow="THE WHOLE QURAN, AT YOUR PACE" title="Quran progress" subtitle="A clear view of where you’ve been, where you are, and what remains." />
      <section className="quran-overview card">
        <div className="quran-overview-main"><span className="overview-icon"><BookOpen size={21} /></span><div><p className="eyebrow">OVERALL COMPLETION</p><strong>{progress.percentage.toFixed(1)}%</strong><span>{progress.completedAyahs.toLocaleString()} of {(progress.completedAyahs + progress.remainingAyahs).toLocaleString()} Ayahs read</span></div></div>
        <div className="overview-bar-wrap"><div className="overview-bar" role="progressbar" aria-label="Overall Quran completion" aria-valuenow={Math.round(progress.percentage)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress.percentage}%` }} /></div><span>{progress.remainingAyahs.toLocaleString()} Ayahs remaining</span></div>
        <div className="overview-divider" />
        <div className="overview-stat"><strong>{progress.completedSurahs}</strong><span>Surahs completed</span></div>
        <div className="overview-stat"><strong>{progress.remainingSurahs}</strong><span>Surahs remaining</span></div>
        <div className="overview-stat"><strong>{progress.pagesCompleted}<small> / 604</small></strong><span>Highest page saved</span></div>
      </section>

      <div className="surah-controls">
        <div className="filter-pills" role="group" aria-label="Filter Surahs">
          {["All Surahs", "Not started", "In progress", "Completed"].map((option) => <button key={option} className={`filter-pill${filter === option ? " selected" : ""}`} onClick={() => setFilter(option)} aria-pressed={filter === option} data-testid={`filter-${option.toLowerCase().replaceAll(" ", "-")}`}>{option}<span>{option === "All Surahs" ? 114 : progress.surahs.filter((surah) => surah.status === option).length}</span></button>)}
        </div>
        <label className="search-field"><Search size={17} /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a Surah" aria-label="Find a Surah" data-testid="input-search-surah" /></label>
      </div>
      <section className="surah-list card" aria-label="Surahs in Quran order">
        <div className="surah-list-heading"><span>SURAH</span><span>ARABIC</span><span>PROGRESS</span><span>STATUS</span></div>
        {visibleSurahs.length === 0 ? <div className="empty-state"><Search size={24} /><strong>No Surahs match your search.</strong><span>Try another name or change the filter.</span></div> : visibleSurahs.map((surah) => <SurahProgressRow key={surah.id} surah={surah} onSelect={setSelected} />)}
      </section>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }}>
        {selected && <SurahDetailDialog surah={selected} onSave={(ayahValue, pageValue) => {
        const entry: ReadingEntry = { id: newId(), surahId: selected.id, ayah: ayahValue, page: pageValue, date: localDateString(), notes: "" };
        update((current) => ({ ...current, readingEntries: [entry, ...current.readingEntries] }));
        setSelected(null);
        }} />}
      </Dialog>
    </>
  );
}

function SurahDetailDialog({ surah, onSave }: { surah: SurahProgress; onSave: (ayah: number, page: number | null) => void }) {
  const [ayah, setAyah] = useState(String(Math.max(1, surah.completed)));
  const [page, setPage] = useState("");
  return (
    <DialogContent className="surah-dialog card" data-testid="dialog-surah-details">
        <p className="eyebrow">SURAH {String(surah.id).padStart(3, "0")}</p>
        <div className="dialog-surah-title"><DialogTitle id="surah-dialog-title">{surah.name}</DialogTitle><span lang="ar" dir="rtl">{surah.arabic}</span></div>
        <DialogDescription className="dialog-translation">{surah.translation} · {surah.verses} Ayahs</DialogDescription>
        <div className="dialog-progress"><span className="progress-track"><i style={{ width: `${surah.percentage}%` }} /></span><strong>{Math.round(surah.percentage)}%</strong></div>
        <p className="dialog-progress-copy">{surah.completed} Ayahs completed · {surah.remaining} remaining</p>
        <form className="dialog-form" onSubmit={(event) => { event.preventDefault(); const pageNumber = page ? Number(page) : null; if (Number(ayah) >= 1 && Number(ayah) <= surah.verses && (pageNumber === null || (pageNumber >= 1 && pageNumber <= 604))) onSave(Number(ayah), pageNumber); }}>
          <label className="field"><span>Last Ayah read</span><input type="number" min="1" max={surah.verses} value={ayah} onChange={(event) => setAyah(event.target.value)} required data-testid="input-dialog-ayah" /></label>
          <label className="field"><span>Mushaf page <i>Optional</i></span><input type="number" min="1" max="604" value={page} onChange={(event) => setPage(event.target.value)} placeholder={`${surah.pageStart}–${surah.pageEnd}`} data-testid="input-dialog-page" /></label>
          <button className="button button-primary" type="submit" data-testid="button-save-surah-progress">Save progress <Check size={16} /></button>
        </form>
    </DialogContent>
  );
}

function BookmarkForm({ onSave }: { onSave: (bookmark: AudioBookmark) => void }) {
  const [type, setType] = useState<"youtube" | "audio">("youtube");
  const [source, setSource] = useState("");
  const [reciter, setReciter] = useState("");
  const [surahId, setSurahId] = useState("1");
  const [ayah, setAyah] = useState("");
  const [hours, setHours] = useState("0");
  const [minutes, setMinutes] = useState("0");
  const [seconds, setSeconds] = useState("0");
  const [notes, setNotes] = useState("");
  const [notice, setNotice] = useState("");
  const currentSurah = getSurah(Number(surahId));
  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const time = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
    const ayahValue = ayah ? Number(ayah) : null;
    if (type === "youtube") {
      try {
        const url = new URL(source);
        if (!["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(url.hostname)) throw new Error();
      } catch {
        setNotice("Enter a valid YouTube video link.");
        return;
      }
    }
    if (type === "audio" && !source.trim()) { setNotice("Enter an audio source or file name."); return; }
    if (ayahValue !== null && (!Number.isInteger(ayahValue) || ayahValue < 1 || ayahValue > currentSurah.verses)) { setNotice(`Choose an Ayah from 1 to ${currentSurah.verses}.`); return; }
    if (![Number(hours), Number(minutes), Number(seconds)].every(Number.isInteger) || Number(hours) < 0 || Number(minutes) < 0 || Number(minutes) > 59 || Number(seconds) < 0 || Number(seconds) > 59) {
      setNotice("Enter a valid timestamp. Minutes and seconds should be 0–59.");
      return;
    }
    onSave({ id: newId(), type, source: source.trim(), reciter: reciter.trim(), surahId: Number(surahId), ayah: ayahValue, seconds: time, notes: notes.trim() });
    setSource(""); setReciter(""); setAyah(""); setHours("0"); setMinutes("0"); setSeconds("0"); setNotes("");
    setNotice("Your bookmark is saved separately from your reading position.");
  };
  return (
    <section className="form-card card bookmark-form-card">
      <div className="form-card-heading"><div className="form-icon"><Plus size={20} /></div><div><h2>Save a listening place</h2><p>Your audio bookmarks stay independent from your Mushaf position.</p></div></div>
      <form className="reading-form" onSubmit={save}>
        <div className="bookmark-type-picker" role="group" aria-label="Bookmark type">
          <button type="button" className={`bookmark-type${type === "youtube" ? " selected" : ""}`} onClick={() => setType("youtube")} aria-pressed={type === "youtube"} data-testid="button-type-youtube"><Youtube size={19} /> YouTube</button>
          <button type="button" className={`bookmark-type${type === "audio" ? " selected" : ""}`} onClick={() => setType("audio")} aria-pressed={type === "audio"} data-testid="button-type-audio"><AudioLines size={19} /> MP3 / audio</button>
        </div>
        <label className="field"><span>{type === "youtube" ? "YouTube video URL" : "Audio source or file name"} <i>Required</i></span><input type={type === "youtube" ? "url" : "text"} value={source} onChange={(event) => setSource(event.target.value)} required placeholder={type === "youtube" ? "https://www.youtube.com/watch?v=…" : "Paste a URL or name the audio file"} data-testid="input-bookmark-source" /></label>
        <div className="field-grid">
          <label className="field"><span>Qari / reciter <i>Optional</i></span><input value={reciter} onChange={(event) => setReciter(event.target.value)} placeholder="Reciter name" data-testid="input-bookmark-reciter" /></label>
          <label className="field"><span>Surah <i>Required</i></span><select value={surahId} onChange={(event) => setSurahId(event.target.value)} data-testid="select-bookmark-surah">{SURAHS.map((surah) => <option value={surah.id} key={surah.id}>{surah.name}</option>)}</select></label>
          <label className="field"><span>Last Ayah <i>Optional</i></span><div className="input-with-suffix"><input type="number" min="1" max={currentSurah.verses} value={ayah} onChange={(event) => setAyah(event.target.value)} placeholder="—" data-testid="input-bookmark-ayah" /><span>of {currentSurah.verses}</span></div></label>
        </div>
        <fieldset className="timestamp-field"><legend>Paused at <i>Hours, minutes, seconds</i></legend><div className="timestamp-inputs">{[["Hours", hours, setHours], ["Minutes", minutes, setMinutes], ["Seconds", seconds, setSeconds]].map(([label, value, setter]) => <label key={String(label)}><input aria-label={String(label)} type="number" min="0" max={label === "Hours" ? 99 : 59} value={String(value)} onChange={(event) => (setter as (value: string) => void)(event.target.value)} data-testid={`input-timestamp-${String(label).toLowerCase()}`} /><span>{String(label).slice(0, 1).toLowerCase()}</span></label>)}</div></fieldset>
        <label className="field"><span>Note <i>Optional</i></span><textarea rows={2} maxLength={400} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="An optional reminder…" data-testid="input-bookmark-notes" /></label>
        {notice && <p className="form-notice" role="status" data-testid="status-bookmark-save">{notice}</p>}
        <button className="button button-primary" type="submit" data-testid="button-save-bookmark"><Check size={17} /> Save audio bookmark</button>
      </form>
    </section>
  );
}

function formatTimestamp(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(totalSeconds % 3600 / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, "0")).join(":");
}

function getResumableYouTubeUrl(source: string, timestamp: number) {
  const url = new URL(source);
  url.searchParams.set("t", `${timestamp}s`);
  return url.toString();
}

function BookmarkItem({ bookmark, onDelete, isActive, setActive }: { bookmark: AudioBookmark; onDelete: () => void; isActive: boolean; setActive: () => void }) {
  const surah = getSurah(bookmark.surahId);
  const validSourceUrl = bookmark.type === "audio" && /^https?:\/\//i.test(bookmark.source);
  const directAudio = validSourceUrl && /\.(mp3|m4a|aac|ogg|wav)(?:$|[?#])/i.test(bookmark.source);
  const openSource = () => {
    if (!validSourceUrl) return;
    const url = new URL(bookmark.source);
    url.hash = `t=${bookmark.seconds}`;
    window.open(url.toString(), "_blank", "noopener,noreferrer");
  };
  return (
    <article className="bookmark-item card" data-testid={`bookmark-${bookmark.id}`}>
      <div className={`bookmark-icon ${bookmark.type === "youtube" ? "youtube-icon" : "audio-icon"}`}>{bookmark.type === "youtube" ? <Youtube size={19} /> : <AudioLines size={19} />}</div>
      <div className="bookmark-body">
        <div className="bookmark-heading"><span className="bookmark-type-label">{bookmark.type === "youtube" ? "YOUTUBE" : "MP3 / AUDIO"}</span><button className="icon-button delete-button" aria-label={`Delete ${bookmark.type} bookmark for ${surah.name}`} onClick={onDelete} data-testid={`button-delete-bookmark-${bookmark.id}`}><Trash2 size={16} /></button></div>
        <h3>{bookmark.reciter || (bookmark.type === "youtube" ? "YouTube recitation" : "Audio bookmark")}</h3>
        <p className="bookmark-surah">{surah.name}{bookmark.ayah ? ` · Ayah ${bookmark.ayah}` : ""}</p>
        <div className="bookmark-meta"><span><Clock3 size={14} /> {formatTimestamp(bookmark.seconds)}</span><span>{bookmark.source}</span></div>
        {bookmark.notes && <p className="bookmark-note">{bookmark.notes}</p>}
        <div className="bookmark-actions">
          {bookmark.type === "youtube" ? <a className="button button-primary button-small" href={getResumableYouTubeUrl(bookmark.source, bookmark.seconds)} target="_blank" rel="noreferrer" data-testid={`button-resume-bookmark-${bookmark.id}`}><ArrowRight size={15} /> Resume on YouTube</a> : directAudio ? <button className="button button-primary button-small" onClick={setActive} data-testid={`button-resume-bookmark-${bookmark.id}`}><Headphones size={15} /> {isActive ? "Audio loaded below" : "Resume audio"}</button> : validSourceUrl ? <button className="button button-outline button-small" onClick={openSource} data-testid={`button-resume-bookmark-${bookmark.id}`}><ArrowRight size={15} /> Open audio source</button> : <span className="resume-unavailable">A source link is needed to reopen audio here.</span>}
        </div>
        {directAudio && isActive && <audio className="audio-player" controls preload="metadata" src={bookmark.source} onLoadedMetadata={(event) => { event.currentTarget.currentTime = bookmark.seconds; }} aria-label={`Resume ${surah.name} audio from ${formatTimestamp(bookmark.seconds)}`} data-testid={`audio-player-${bookmark.id}`} />}
      </div>
    </article>
  );
}

function BookmarksPage({ data, update }: { data: WirdyData; update: (change: (data: WirdyData) => WirdyData) => void }) {
  const [activeAudio, setActiveAudio] = useState("");
  const youtubeBookmarks = data.audioBookmarks.filter((bookmark) => bookmark.type === "youtube");
  const audioBookmarks = data.audioBookmarks.filter((bookmark) => bookmark.type === "audio");
  return (
    <>
      <PageHeading eyebrow="LISTENING, YOUR WAY" title="Audio bookmarks" subtitle="Keep your listening place separate from your Mushaf reading position." />
      <div className="bookmarks-layout">
        <BookmarkForm onSave={(bookmark) => update((current) => ({ ...current, audioBookmarks: [bookmark, ...current.audioBookmarks] }))} />
        <aside className="audio-note-card card">
          <span className="tip-icon audio-tip"><Headphones size={18} /></span><p className="eyebrow">LISTENING NOTES</p><h3>Your audio place is its own.</h3><p>Saving a listening timestamp never changes your Surah and Ayah reading position. You can follow along or listen on its own.</p><div className="tip-divider" /><p className="audio-note-small"><CircleHelp size={15} /> Direct audio resumes when your browser can play the linked file. Other sources open at the saved time when supported.</p>
        </aside>
      </div>

      <BookmarkSection title="YouTube bookmarks" eyebrow="VIDEO RECITATIONS" icon={<Youtube size={17} />} items={youtubeBookmarks} activeAudio={activeAudio} setActiveAudio={setActiveAudio} update={update} empty="Your saved YouTube videos will appear here." />
      <BookmarkSection title="MP3 / audio bookmarks" eyebrow="AUDIO FILES & LINKS" icon={<AudioLines size={17} />} items={audioBookmarks} activeAudio={activeAudio} setActiveAudio={setActiveAudio} update={update} empty="Your saved audio sources will appear here." />
    </>
  );
}

function BookmarkSection({ title, eyebrow, icon, items, activeAudio, setActiveAudio, update, empty }: {
  title: string; eyebrow: string; icon: ReactNode; items: AudioBookmark[]; activeAudio: string; setActiveAudio: (id: string) => void;
  update: (change: (data: WirdyData) => WirdyData) => void; empty: string;
}) {
  return (
    <section className="bookmark-section">
      <div className="section-title-row"><div><p className="eyebrow">{eyebrow}</p><h2>{icon} {title}</h2></div><span className="history-count">{items.length}</span></div>
      {items.length === 0 ? <div className="bookmark-empty card"><span>{icon}</span><p>{empty}</p></div> : <div className="bookmark-list">{items.map((bookmark) => <BookmarkItem key={bookmark.id} bookmark={bookmark} isActive={activeAudio === bookmark.id} setActive={() => setActiveAudio(bookmark.id)} onDelete={() => update((current) => ({ ...current, audioBookmarks: current.audioBookmarks.filter((item) => item.id !== bookmark.id) }))} />)}</div>}
    </section>
  );
}

function AchievementsPage({ data }: { data: WirdyData }) {
  const progress = getOverallProgress(data.readingEntries);
  const activityDates = Object.entries(data.portionChecks).filter(([, checks]) => checks.some(Boolean)).map(([date]) => date);
  const streak = getStreaks(data.readingEntries, activityDates);
  const { milestones, gems } = calculateMilestones(data.readingEntries);
  return (
    <>
      <PageHeading eyebrow="SMALL MOMENTS, MEANINGFUL MILESTONES" title="Your achievements" subtitle="A gentle record of the steps you’ve taken. No leaderboards, no pressure." />
      <section className="achievement-summary">
        <article className="achievement-stat card"><span className="achievement-stat-icon streak-icon"><Sparkles size={19} /></span><span className="achievement-stat-label">Current streak</span><strong>{streak.current}<small> days</small></strong><span className="achievement-stat-detail">Longest: {streak.longest} days</span></article>
        <article className="achievement-stat card"><span className="achievement-stat-icon gem-icon"><Gem size={19} /></span><span className="achievement-stat-label">Gems earned</span><strong>{gems}</strong><span className="achievement-stat-detail">For meaningful moments</span></article>
        <article className="achievement-stat card"><span className="achievement-stat-icon surah-completed-icon"><CheckCircle2 size={19} /></span><span className="achievement-stat-label">Surahs completed</span><strong>{progress.completedSurahs}<small> / 114</small></strong><span className="achievement-stat-detail">{progress.completedAyahs.toLocaleString()} Ayahs reached</span></article>
      </section>
      <section className="milestones-section card">
        <div className="section-title-row"><div><p className="eyebrow">YOUR MILESTONES</p><h2>Every step counts</h2></div><span className="symbolic-gem-note"><Gem size={14} /> Gems are symbolic, never purchasable</span></div>
        <div className="milestone-list">
          {milestones.map((milestone) => (
            <article className={`milestone-row${milestone.earned ? " earned" : ""}`} key={milestone.id} data-testid={`milestone-${milestone.id}`}>
              <span className="milestone-gem"><Gem size={20} /></span><div className="milestone-copy"><strong>{milestone.label}</strong><span>{milestone.earned ? "A beautiful moment in your journey." : "Waiting for you, whenever you’re ready."}</span></div>
              <span className={`milestone-reward${milestone.special ? " special" : ""}`}>{milestone.gems} {milestone.gems === 1 ? "Gem" : "Gems"}</span>
              {milestone.earned && <span className="milestone-check" aria-label="Earned"><Check size={14} /></span>}
            </article>
          ))}
        </div>
      </section>
      <div className="gentle-note"><Heart size={17} /><p><strong>Progress is yours alone.</strong> A missed day never erases the reading you’ve already saved.</p></div>
    </>
  );
}

function SettingsPage({ data, update, reset, importData }: {
  data: WirdyData; update: (change: (data: WirdyData) => WirdyData) => void; reset: () => void; importData: (data: WirdyData) => boolean;
}) {
  const [startDate, setStartDate] = useState(data.goalStartDate ?? "");
  const [targets, setTargets] = useState(data.portionTargets.map(String));
  const [goalNotice, setGoalNotice] = useState("");
  const [backupNotice, setBackupNotice] = useState("");
  const importFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isValidWirdyData(parsed)) throw new Error("This file is not a valid MyWirdy backup.");
      if (!window.confirm("Import this backup and replace the data saved in this browser?")) return;
      setBackupNotice(importData(parsed) ? "Backup restored successfully." : "The backup could not be saved.");
    } catch (error) {
      setBackupNotice(error instanceof Error ? error.message : "Could not read this backup file.");
    } finally {
      event.target.value = "";
    }
  };
  const exportBackup = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `mywirdy-backup-${localDateString()}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    setBackupNotice("Your backup file has been downloaded.");
  };
  const saveGoal = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const numbers = targets.map(Number);
    if (numbers.length !== 5 || numbers.some((number) => !Number.isInteger(number) || number < 0 || number > 99) || numbers.reduce((sum, value) => sum + value, 0) === 0) {
      setGoalNotice("Enter page targets from 0 to 99, with at least one page per day.");
      return;
    }
    update((current) => ({ ...current, goalStartDate: startDate || null, portionTargets: numbers }));
    setGoalNotice("Your 30-day reading goal is saved.");
  };
  const clearAll = () => {
    if (!window.confirm("Clear all MyWirdy reading positions, history, audio bookmarks, and goal progress from this browser? Export a backup first if you want to keep a copy.")) return;
    reset();
    setStartDate("");
    setTargets(["4", "4", "4", "4", "4"]);
    setGoalNotice("");
    setBackupNotice("Your saved MyWirdy data has been cleared from this browser.");
  };
  return (
    <>
      <PageHeading eyebrow="YOUR PREFERENCES & YOUR DATA" title="Settings & backup" subtitle="Your reading journey belongs to you. Choose a goal and keep a copy of your data if you’d like." />
      <div className="settings-layout">
        <section className="settings-card card">
          <div className="settings-section-heading"><span className="settings-icon"><MoonStar size={19} /></span><div><h2>30-day reading goal</h2><p>604-page Madinah Mushaf plan. Choose your first day and adjust the portions.</p></div></div>
          <form className="settings-form" onSubmit={saveGoal}>
            <label className="field"><span>Day 1 begins <i>Optional</i></span><input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} data-testid="input-goal-start-date" /></label>
            <div className="target-fields">
              <p className="field-label">Pages at each Salah <span>Standard: 4 pages each, with one extra page on days 7, 14, 21 and 28.</span></p>
              {PORTION_NAMES.map((name, index) => <label className="target-input" key={name}><span>{name}</span><div><input type="number" min="0" max="99" value={targets[index] ?? "0"} onChange={(event) => setTargets((current) => current.map((target, targetIndex) => targetIndex === index ? event.target.value : target))} aria-label={`${name} page target`} data-testid={`input-goal-${name.toLowerCase()}`} /><span>pages</span></div></label>)}
            </div>
            <p className="goal-math-note"><CircleHelp size={15} /> Your page plan is separate from Ayah-based Quran progress. Juz boundaries are not assumed to match daily page targets.</p>
            {goalNotice && <p className="form-notice" role="status" data-testid="status-goal-save">{goalNotice}</p>}
            <button className="button button-primary" type="submit" data-testid="button-save-goal">Save reading goal <Check size={16} /></button>
          </form>
        </section>
        <section className="settings-card card">
          <div className="settings-section-heading"><span className="settings-icon backup-icon"><ArrowDownToLine size={19} /></span><div><h2>Back up your data</h2><p>Download a private copy to keep or move to another browser.</p></div></div>
          <div className="backup-explainer"><ShieldCheck size={18} /><p>Your entries and bookmarks are saved in this browser only. MyWirdy does not upload your personal notes or reading activity.</p></div>
          <div className="settings-actions"><button className="button button-outline" onClick={exportBackup} data-testid="button-export-backup"><ArrowDownToLine size={16} /> Download backup</button><label className="button button-outline import-button"><ArrowRight size={16} /> Restore backup<input type="file" accept="application/json,.json" onChange={importFile} aria-label="Choose a MyWirdy backup file" data-testid="input-import-backup" /></label></div>
          {backupNotice && <p className="form-notice" role="status" data-testid="status-backup">{backupNotice}</p>}
          <p className="storage-caveat">Clearing browser data may erase your saved progress. Use an exported backup to restore it, or open MyWirdy in another browser and import the backup there.</p>
        </section>
      </div>
      <section className="danger-zone card">
        <div><h2>Clear this browser’s data</h2><p>Remove all saved MyWirdy progress, history, bookmarks and goal settings from this browser.</p></div>
        <button className="button button-danger-outline" onClick={clearAll} data-testid="button-clear-data"><Trash2 size={16} /> Clear saved data</button>
      </section>
      <div className="data-source-note"><span className="source-mark">Q</span><p><strong>Quran data source</strong><br />Surah names, Arabic names, Ayah counts, Madinah Mushaf page ranges and Juz boundaries are bundled from Quran.com’s API datasets for offline use. <a href="https://quran.com" target="_blank" rel="noreferrer">Quran.com</a></p></div>
    </>
  );
}

function NotFound() {
  return <section className="not-found card"><span className="not-found-icon"><Search size={22} /></span><p className="eyebrow">PAGE NOT FOUND</p><h1>Let’s find your way back.</h1><p>This page isn’t part of your MyWirdy journey.</p><Link href="/" className="button button-primary" data-testid="link-return-home"><ArrowLeft size={16} /> Back to home</Link></section>;
}

export default App;
