import { useState, type FormEvent } from "react";
import { ArrowRight, BookOpen, CalendarDays, Check, Clock3, Sparkles } from "lucide-react";
import { MAX_READING_PLAN_DAYS, SCHEDULE_OPTIONS } from "../lib/reading-schedules";
import { TOTAL_MUSHAF_PAGES, type ReadingPlanSelection } from "../lib/wirdy-data";
import "./reading-plan-onboarding.css";

export type ResumeSavedSummary = {
  surahAyah?: string;
  physicalPage?: number;
  scheduleName?: string;
};

type Props = {
  onComplete(selection: ReadingPlanSelection): void;
  initialSelection?: Pick<ReadingPlanSelection, "scheduleId" | "scheduleType" | "durationDays" | "completions" | "startDate">;
  resumeSummary?: ResumeSavedSummary;
  onCancel?: () => void;
  onResume?: () => void;
  returningUser?: boolean;
  changeMode?: boolean;
};

const durationPresets = [7, 14, 30, 60, 90, 180, 365] as const;
const completionPresets = [1, 2, 3, 4] as const;

function todayLocalDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function isPositiveWholeNumber(value: string) {
  return /^\d+$/.test(value.trim()) && Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

export function ReadingPlanOnboarding({
  onComplete,
  initialSelection,
  resumeSummary,
  onCancel,
  onResume,
  returningUser = false,
  changeMode = false,
}: Props) {
  const initialDurationIsPreset = initialSelection
    ? durationPresets.includes(initialSelection.durationDays as (typeof durationPresets)[number])
    : true;
  const initialCompletionsIsPreset = initialSelection
    ? completionPresets.includes(initialSelection.completions as (typeof completionPresets)[number])
    : true;
  const [scheduleId, setScheduleId] = useState<ReadingPlanSelection["scheduleId"] | "">(
    initialSelection?.scheduleId ?? "",
  );
  const [startDate, setStartDate] = useState(initialSelection?.startDate ?? todayLocalDate());
  const [durationChoice, setDurationChoice] = useState<string>(
    initialSelection
      ? initialDurationIsPreset ? String(initialSelection.durationDays) : "custom"
      : "30",
  );
  const [completionChoice, setCompletionChoice] = useState<string>(
    initialSelection
      ? initialCompletionsIsPreset ? String(initialSelection.completions) : "custom"
      : "1",
  );
  const [customDuration, setCustomDuration] = useState(
    initialSelection && !initialDurationIsPreset ? String(initialSelection.durationDays) : "",
  );
  const [customCompletions, setCustomCompletions] = useState(
    initialSelection && !initialCompletionsIsPreset ? String(initialSelection.completions) : "",
  );
  const [error, setError] = useState("");

  const selectedSchedule = SCHEDULE_OPTIONS.find((option) => option.id === scheduleId);
  const isCustom = scheduleId === "custom";

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!selectedSchedule) {
      setError("Choose a reading schedule to continue.");
      return;
    }
    if (!startDate) {
      setError("Choose a start date for your reading plan.");
      return;
    }

    let durationDays: number;
    let completions: number;
    if (selectedSchedule.id === "custom") {
      durationDays = durationChoice === "custom" ? Number(customDuration) : Number(durationChoice);
      completions = completionChoice === "custom" ? Number(customCompletions) : Number(completionChoice);
      if (durationChoice === "custom" && !isPositiveWholeNumber(customDuration)) {
        setError("Enter a duration as a positive whole number of days.");
        return;
      }
      if (completionChoice === "custom" && !isPositiveWholeNumber(customCompletions)) {
        setError("Enter a completion count as a positive whole number.");
        return;
      }
    } else {
      durationDays = selectedSchedule.defaultDurationDays ?? 1;
      completions = 1;
    }

    if (
      !Number.isSafeInteger(durationDays)
      || durationDays < 1
      || durationDays > MAX_READING_PLAN_DAYS
    ) {
      setError(`Choose a duration from 1 to ${MAX_READING_PLAN_DAYS.toLocaleString()} days.`);
      return;
    }
    if (
      !Number.isSafeInteger(completions)
      || completions < 1
      || !Number.isSafeInteger(TOTAL_MUSHAF_PAGES * completions)
      || !Number.isSafeInteger(TOTAL_MUSHAF_PAGES * completions * durationDays)
    ) {
      setError("Enter a valid positive number of Quran completions.");
      return;
    }

    onComplete({
      scheduleId: selectedSchedule.id,
      scheduleType: selectedSchedule.type,
      startDate,
      durationDays,
      completions,
    });
  };

  return (
    <main className="rpo-page">
      <div className="rpo-shell">
        <header className="rpo-brand" aria-label="MyWirdy">
          <span className="rpo-brand-mark" aria-hidden="true"><BookOpen size={19} strokeWidth={1.8} /></span>
          <span className="rpo-brand-name">MyWirdy</span>
          <span className="rpo-brand-divider" aria-hidden="true" />
          <span className="rpo-brand-caption">My Wird. My pace. My Quran journey.</span>
          {onCancel && (
            <button type="button" className="rpo-cancel" onClick={onCancel} data-testid="button-cancel-schedule-selection">
              Back to dashboard
            </button>
          )}
        </header>

        <div className="rpo-layout">
          <section className="rpo-intro" aria-labelledby="rpo-title">
            <div className="rpo-intro-orbit" aria-hidden="true">
              <span className="rpo-orbit-ring rpo-orbit-ring-one" />
              <span className="rpo-orbit-ring rpo-orbit-ring-two" />
              <span className="rpo-orbit-center"><BookOpen size={25} strokeWidth={1.5} /></span>
              <span className="rpo-orbit-dot" />
            </div>
            <p className="rpo-eyebrow"><span /> YOUR READING PRACTICE</p>
            <h1 id="rpo-title">
              {changeMode ? <>Choose a New{" "}<br />Path</> : <>Choose{" "}<br />Your Path</>}
            </h1>
            {!changeMode ? (
              <div className="rpo-value-block" data-testid="welcome-value-statement">
                <h2 className="rpo-value-heading">Build a steady Quran reading schedule.</h2>
                <p className="rpo-subtitle">
                  Choose a reading plan, track your progress across the five Salah, and keep your place in your Quran journey.
                </p>
              </div>
            ) : (
              <p className="rpo-subtitle">
                Select a new schedule, then choose how to handle your existing reading records.
              </p>
            )}
            <div className="rpo-intro-rule" />
            <div className="rpo-personal-note">
              <Sparkles size={15} strokeWidth={1.8} aria-hidden="true" />
              <span>Let the Quran have a place in your blessed day.</span>
            </div>
          </section>

          <form className="rpo-form" onSubmit={handleSubmit} noValidate>
            {onResume && (
              <div className="rpo-resume-section">
                <button
                  type="button"
                  className="rpo-resume-button"
                  onClick={onResume}
                  data-testid="button-resume-mywirdy"
                >
                  <span className="rpo-resume-copy">
                    <strong>Resume MyWirdy</strong>
                    <span>
                      {initialSelection
                        ? "Continue your plan from your saved reading position."
                        : "Open your existing tracker and saved records."}
                    </span>
                  </span>
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
                {resumeSummary && (resumeSummary.surahAyah || resumeSummary.physicalPage || resumeSummary.scheduleName) && (
                  <dl className="rpo-resume-details" data-testid="resume-saved-details">
                    {resumeSummary.surahAyah && (
                      <div className="rpo-resume-detail">
                        <dt>Position</dt>
                        <dd data-testid="resume-detail-surah-ayah">{resumeSummary.surahAyah}</dd>
                      </div>
                    )}
                    {resumeSummary.physicalPage && (
                      <div className="rpo-resume-detail">
                        <dt>Mushaf page</dt>
                        <dd data-testid="resume-detail-page">
                          Page {resumeSummary.physicalPage} of {TOTAL_MUSHAF_PAGES}
                        </dd>
                      </div>
                    )}
                    {resumeSummary.scheduleName && (
                      <div className="rpo-resume-detail">
                        <dt>Schedule</dt>
                        <dd data-testid="resume-detail-schedule">{resumeSummary.scheduleName}</dd>
                      </div>
                    )}
                  </dl>
                )}
                <p className="rpo-resume-divider">Or choose a different schedule</p>
              </div>
            )}
            <fieldset className="rpo-schedule-fieldset">
              <legend className="rpo-section-label">
                <span className="rpo-step">01</span>
                <span>Choose a path for your Quran journey</span>
              </legend>
              <div className="rpo-options" role="radiogroup" aria-label="Reading schedule">
                {SCHEDULE_OPTIONS.map((option, index) => (
                  <label
                    className={`rpo-option${scheduleId === option.id ? " is-selected" : ""}`}
                    key={option.id}
                    data-testid={`option-schedule-${option.id}`}
                  >
                    <input
                      type="radio"
                      name="reading-schedule"
                      value={option.id}
                      checked={scheduleId === option.id}
                      onChange={() => {
                        setScheduleId(option.id);
                        if (returningUser && initialSelection && option.id !== initialSelection.scheduleId) {
                          setStartDate(todayLocalDate());
                        }
                        setError("");
                      }}
                      data-testid={`input-schedule-${option.id}`}
                    />
                    <span className="rpo-option-index" aria-hidden="true">0{index + 1}</span>
                    <span className="rpo-option-copy">
                      <span className="rpo-option-title">{option.name}</span>
                      <span className="rpo-option-description">{option.description}</span>
                    </span>
                    <span className="rpo-radio-mark" aria-hidden="true"><Check size={13} strokeWidth={2.5} /></span>
                  </label>
                ))}
              </div>
            </fieldset>

            <section className="rpo-date-section" aria-labelledby="rpo-date-label">
              <div className="rpo-section-label">
                <span className="rpo-step">02</span>
                <label id="rpo-date-label" htmlFor="rpo-start-date">Choose your first day</label>
              </div>
              <label className="rpo-date-control" htmlFor="rpo-start-date">
                <CalendarDays size={18} strokeWidth={1.7} aria-hidden="true" />
                <span className="rpo-date-hint">Start date</span>
                <input
                  id="rpo-start-date"
                  type="date"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                  aria-label="Reading plan start date"
                  data-testid="input-start-date"
                />
              </label>
            </section>

            {isCustom && (
              <section className="rpo-custom-section" aria-label="Custom plan settings" data-testid="panel-custom-settings">
                <div className="rpo-custom-heading">
                  <span className="rpo-step">03</span>
                  <span>Shape your own plan</span>
                </div>
                <div className="rpo-custom-grid">
                  <fieldset className="rpo-preset-group">
                    <legend className="rpo-preset-title"><Clock3 size={15} aria-hidden="true" /> Completion duration</legend>
                    <div className="rpo-preset-list" role="radiogroup" aria-label="Duration in days">
                      {durationPresets.map((days) => (
                        <label className={`rpo-preset${durationChoice === String(days) ? " is-active" : ""}`} key={days}>
                          <input
                            type="radio"
                            name="duration"
                            value={days}
                            checked={durationChoice === String(days)}
                            onChange={() => setDurationChoice(String(days))}
                            data-testid={`input-duration-${days}`}
                          />
                          <span>{days} days</span>
                        </label>
                      ))}
                      <label className={`rpo-preset rpo-preset-custom${durationChoice === "custom" ? " is-active" : ""}`}>
                        <input
                          type="radio"
                          name="duration"
                          value="custom"
                          checked={durationChoice === "custom"}
                          onChange={() => setDurationChoice("custom")}
                          data-testid="input-duration-custom"
                        />
                        <span>Custom number of days</span>
                      </label>
                    </div>
                    {durationChoice === "custom" && (
                      <label className="rpo-number-field">
                        <span>Number of days</span>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          inputMode="numeric"
                          value={customDuration}
                          onChange={(event) => setCustomDuration(event.target.value)}
                          placeholder="e.g. 45"
                          aria-label="Custom duration in days"
                          data-testid="input-custom-duration"
                        />
                      </label>
                    )}
                  </fieldset>

                  <fieldset className="rpo-preset-group">
                    <legend className="rpo-preset-title"><BookOpen size={15} aria-hidden="true" /> Quran completions</legend>
                    <div className="rpo-preset-list rpo-completion-list" role="radiogroup" aria-label="Number of Khatms">
                      {completionPresets.map((count) => (
                        <label className={`rpo-preset${completionChoice === String(count) ? " is-active" : ""}`} key={count}>
                          <input
                            type="radio"
                            name="completions"
                            value={count}
                            checked={completionChoice === String(count)}
                            onChange={() => setCompletionChoice(String(count))}
                            data-testid={`input-completions-${count}`}
                          />
                          <span>{count} {count === 1 ? "Khatm" : "Khatms"}</span>
                        </label>
                      ))}
                      <label className={`rpo-preset rpo-preset-custom${completionChoice === "custom" ? " is-active" : ""}`}>
                        <input
                          type="radio"
                          name="completions"
                          value="custom"
                          checked={completionChoice === "custom"}
                          onChange={() => setCompletionChoice("custom")}
                          data-testid="input-completions-custom"
                        />
                        <span>Custom number</span>
                      </label>
                    </div>
                    {completionChoice === "custom" && (
                      <label className="rpo-number-field">
                        <span>Number of Khatms</span>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          inputMode="numeric"
                          value={customCompletions}
                          onChange={(event) => setCustomCompletions(event.target.value)}
                          placeholder="e.g. 5"
                          aria-label="Custom number of Khatms"
                          data-testid="input-custom-completions"
                        />
                      </label>
                    )}
                  </fieldset>
                </div>
              </section>
            )}

            <p className="rpo-settings-note" data-testid="text-settings-note">
              {changeMode
                ? "Your current data will not change until you choose and confirm how to continue."
                : returningUser
                  ? "Your saved reading records and position stay unchanged unless you choose a schedule change."
                  : "You can change your reading schedule later in Settings."}
            </p>

            {error && <p className="rpo-error" role="alert" data-testid="status-onboarding-error">{error}</p>}

            <button
              className={`rpo-submit${returningUser && !changeMode ? " rpo-submit-secondary" : ""}`}
              type="submit"
              data-testid="button-begin-reading"
            >
              <span>
                {changeMode
                  ? "Continue to plan options"
                  : returningUser
                    ? scheduleId ? "Continue with selected schedule" : "Choose a schedule"
                    : "Begin my reading"}
              </span>
              <span className="rpo-submit-arrow" aria-hidden="true"><ArrowRight size={17} strokeWidth={1.8} /></span>
            </button>
          </form>
        </div>
        <footer className="rpo-footer">
          <div className="rpo-footer-quote">
            <span className="rpo-footer-line" />
            <span>Your journey begins with a single page.</span>
            <span className="rpo-footer-line" />
          </div>
          <p className="rpo-privacy-note" data-testid="text-privacy-note">
            Your reading progress is saved on this device. You can export a backup anytime in Settings.
          </p>
        </footer>
      </div>
    </main>
  );
}

export default ReadingPlanOnboarding;
