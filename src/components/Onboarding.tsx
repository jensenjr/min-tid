import { REPORT_STYLES } from "../lib/reportStyle";
import { DEFAULT_START_FLEX_MIN, START_FLEX_OPTIONS } from "../lib/startFlex";
import type { ReportingMode } from "../lib/types";
import { useEffect, useState } from "react";
import {
  type DayKey,
  type DayConfig,
  type WeekSchedule,
  DAY_KEYS,
  DAY_LABEL_SHORT,
  DEFAULT_SCHEDULE,
  shiftMinutes,
  netDayMin,
  weeklyNetMin,
  fmtMin,
  addDaysStr,
  mondayOfStr,
} from "../lib/schedule";
import { ymdLocal } from "../lib/dates";
import {
  syncRegister,
  syncLogin,
  syncSendPhoneCode,
  syncVerifyPhone,
  type SyncState,
  SYNC_PHONE_KEY,
} from "../lib/sync";
import RecoveryKeySheet from "./RecoveryKeySheet";
import TimeField from "./TimeField";
import RotationEditor from "./schedule/RotationEditor";
import { Ico } from "./icons";

export type OnboardingResult = {
  name: string;
  department?: string;
  schedule: WeekSchedule;
  /** Set when the new user chose a rotating schedule (2–8 weeks, e.g. every other week). */
  rotation?: { weeks: WeekSchedule[]; anchorMonday: string };
  syncToken?: string;
  syncUsername?: string;
  restoredState?: SyncState;
  syncRev?: number;
  /** Stämplare ("punch") or Justerare ("schedule"); unset for a returning user. */
  reportingMode?: ReportingMode;
  /** "Flexibel starttid" in minutes (0 = never ask); unset for a returning user. */
  startFlexMin?: number;
};

type Step = "welcome" | "login" | "info" | "style" | "startflex" | "choice" | "schedule" | "sync";

// ─── TimePicker — compact TimeField (type a time, or tap the clock) ─────
function TimePicker({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <TimeField
      value={value}
      onChange={onChange}
      disabled={disabled}
      compact
      className=""
      style={{
        flex: "0 0 58px",
        padding: "5px 0",
        borderRadius: "10px",
        border: "1.5px solid var(--pc-line)",
        fontSize: "15px",
        fontWeight: 700,
        color: disabled ? "var(--pc-line-strong)" : "var(--pc-ink)",
        background: disabled ? "var(--pc-apricot)" : "var(--pc-apricot)",
        textAlign: "center",
        outline: "none",
      }}
    />
  );
}

// ─── LunchInput — number input for lunch minutes (0–90) ────────
function LunchInput({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  // Text state so the field can be emptied while typing — a number-bound input snapped an
  // emptied field straight back to "0" and you typed after it ("045").
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(String(value));
  }, [value, focused]);

  return (
    <input
      type="text"
      inputMode="numeric"
      maxLength={2}
      aria-label="Lunch i minuter"
      value={text}
      disabled={disabled}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const digits = e.target.value.replace(/D/g, "");
        setText(digits);
        if (digits !== "") onChange(Math.min(90, parseInt(digits, 10)));
      }}
      onBlur={() => {
        setFocused(false);
        const v = text === "" ? 0 : Math.min(90, parseInt(text, 10));
        setText(String(v));
        if (v !== value) onChange(v);
      }}
      style={
        {
          width: "44px",
          padding: "5px 4px",
          borderRadius: "10px",
          border: "1.5px solid var(--pc-line)",
          fontSize: "15px",
          fontWeight: 700,
          color: disabled ? "var(--pc-line-strong)" : "var(--pc-taupe)",
          background: disabled ? "var(--pc-apricot)" : "var(--pc-orange-tint)",
          outline: "none",
          textAlign: "center",
          boxSizing: "border-box",
          MozAppearance: "textfield",
        } as React.CSSProperties
      }
    />
  );
}

// ─── WeekScheduleEditor — shared by Onboarding + SettingsModal ─
export function WeekScheduleEditor({
  schedule,
  onChange,
}: {
  schedule: WeekSchedule;
  onChange: (s: WeekSchedule) => void;
}) {
  const [bulkStart, setBulkStart] = useState("08:00");
  const [bulkEnd, setBulkEnd] = useState("17:00");
  const [bulkLunch, setBulkLunch] = useState(60);

  function setDay(key: DayKey, patch: Partial<DayConfig>) {
    onChange({ ...schedule, [key]: { ...schedule[key], ...patch } });
  }

  function applyBulk() {
    const next = { ...schedule };
    for (const k of DAY_KEYS) {
      if (next[k].active) {
        next[k] = { ...next[k], startTime: bulkStart, endTime: bulkEnd, lunchMinutes: bulkLunch };
      }
    }
    onChange(next);
  }

  return (
    <div className="w-full space-y-2">
      {/* Lunch convention hint */}
      <div className="bg-pc-peach/60 border border-pc-line rounded-[14px] px-3 py-2 text-[12px] text-pc-ink leading-snug mb-1">
        <span className="font-bold">
          <Ico name="utensils" /> Lunch räknas av automatiskt
        </span>
        <span className="text-pc-muted">
          {" "}
          — stämpla inte ut för lunch, minuterna nedan dras från din punchade tid.
        </span>
      </div>

      {/* Quick-fill */}
      <div className="bg-pc-apricot rounded-[14px] px-4 py-3 border border-pc-line mb-1">
        <div className="text-[12px] font-semibold text-pc-muted mb-2">Fyll alla aktiva dagar</div>
        <div className="flex items-center gap-2 flex-wrap">
          <TimePicker value={bulkStart} onChange={setBulkStart} />
          <span className="text-[13px] font-bold text-pc-muted">→</span>
          <TimePicker value={bulkEnd} onChange={setBulkEnd} />
          <span className="text-[11px] text-pc-muted font-bold">
            <Ico name="utensils" />
          </span>
          <LunchInput value={bulkLunch} onChange={setBulkLunch} />
          <button
            onClick={applyBulk}
            className="ml-auto shrink-0 px-3 py-1.5 rounded-[10px] border border-pc-orange text-pc-orange font-bold text-[12px] bg-pc-surface active:scale-[0.97] transition-transform"
          >
            Tillämpa
          </button>
        </div>
      </div>

      {/* Day cards — two-row layout to avoid cramping on mobile */}
      {DAY_KEYS.map((key) => {
        const cfg = schedule[key];
        const isWeekend = key === "sat" || key === "sun";
        const net = netDayMin(cfg);

        return (
          <div
            key={key}
            className="bg-pc-surface rounded-[16px] px-3 py-2.5 border border-pc-line transition-opacity"
            style={{ opacity: cfg.active ? 1 : 0.45 }}
          >
            {/* Row 1: day label · net duration · toggle */}
            <div className="flex items-center justify-between mb-2">
              <span
                className="text-[14px] font-extrabold"
                style={{ color: isWeekend ? "var(--pc-sand)" : "var(--pc-ink)" }}
              >
                {DAY_LABEL_SHORT[key]}
              </span>
              <div className="flex items-center gap-2">
                <span
                  className="text-[12px] font-bold tabular-nums"
                  style={{ color: cfg.active ? "var(--pc-taupe)" : "var(--pc-line-strong)" }}
                >
                  {cfg.active ? fmtMin(net) : "—"}
                </span>
                <button
                  onClick={() => setDay(key, { active: !cfg.active })}
                  className="shrink-0 w-8 h-8 rounded-xl flex items-center justify-center transition-colors"
                  style={{ background: cfg.active ? "var(--pc-orange)" : "var(--pc-line-2)" }}
                  aria-label={cfg.active ? "Inaktivera" : "Aktivera"}
                >
                  {cfg.active ? (
                    <svg
                      viewBox="0 0 24 24"
                      className="w-4 h-4 text-white"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  ) : (
                    <svg
                      viewBox="0 0 24 24"
                      className="w-4 h-4"
                      fill="none"
                      stroke="var(--pc-line-strong)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {/* Row 2: start → end, lunch */}
            <div className="flex items-center gap-2">
              <TimePicker
                value={cfg.startTime}
                onChange={(v) => setDay(key, { startTime: v })}
                disabled={!cfg.active}
              />
              <span className="text-[12px] text-pc-muted font-bold shrink-0">→</span>
              <TimePicker
                value={cfg.endTime}
                onChange={(v) => setDay(key, { endTime: v })}
                disabled={!cfg.active}
              />
              <span className="text-[13px] shrink-0 ml-auto text-pc-muted">
                <Ico name="utensils" />
              </span>
              <LunchInput
                value={cfg.lunchMinutes}
                onChange={(v) => setDay(key, { lunchMinutes: v })}
                disabled={!cfg.active}
              />
              <span className="text-[11px] text-pc-muted font-semibold shrink-0">min</span>
            </div>
          </div>
        );
      })}

      {/* Weekly total */}
      <div className="mt-1 bg-pc-peach rounded-2xl px-4 py-3 flex items-center justify-between">
        <span className="text-[12px] font-bold text-pc-orange-deep uppercase tracking-wide">
          Netto / vecka
        </span>
        <span className="text-[20px] font-extrabold tabular-nums text-pc-orange-deep">
          {fmtMin(weeklyNetMin(schedule))}
        </span>
      </div>
    </div>
  );
}

// ─── Main Onboarding ──────────────────────────────────────────
export default function Onboarding({ onComplete }: { onComplete: (r: OnboardingResult) => void }) {
  const [step, setStep] = useState<Step>("welcome");
  const [name, setName] = useState("");
  const [nameErr, setNameErr] = useState("");
  const [department, setDepartment] = useState("");
  const [weeks, setWeeks] = useState<WeekSchedule[]>([DEFAULT_SCHEDULE]);
  const [weekCount, setWeekCount] = useState(1);
  const [startWeek, setStartWeek] = useState(1);
  const schedule = weeks[0];
  const [mode, setMode] = useState<ReportingMode>("punch");
  const [startFlex, setStartFlex] = useState<number>(DEFAULT_START_FLEX_MIN);

  function finish(
    sched: WeekSchedule,
    syncToken?: string,
    syncUsername?: string,
    restoredState?: SyncState,
    syncRev?: number,
  ) {
    const rotation =
      !restoredState && weekCount > 1
        ? {
            weeks: weeks.slice(0, weekCount),
            anchorMonday: addDaysStr(mondayOfStr(ymdLocal(new Date())), -(startWeek - 1) * 7),
          }
        : undefined;
    onComplete({
      name: name.trim(),
      department: department.trim() || undefined,
      schedule: sched,
      rotation,
      syncToken,
      syncUsername,
      restoredState,
      syncRev,
      reportingMode: mode,
      startFlexMin: startFlex,
    });
  }

  function finishFromLogin(
    token: string,
    state: SyncState | null,
    username: string,
    syncRev: number,
  ) {
    // Returning user: use the synced name/department/schedule.
    onComplete({
      name: (state?.name ?? username).trim(),
      department: state?.department?.trim() || undefined,
      schedule: state?.schedule ? (state.schedule as WeekSchedule) : DEFAULT_SCHEDULE,
      syncToken: token,
      syncUsername: username,
      restoredState: state ?? undefined,
      syncRev,
    });
  }

  // ── Step: Welcome — new vs returning ─────────────────────────
  if (step === "welcome")
    return (
      <Screen>
        <Logo />
        <h1 className="text-[28px] font-extrabold tracking-tight text-pc-ink mb-2">Välkommen!</h1>
        <p className="text-[14px] text-pc-muted mb-7 leading-relaxed text-center max-w-[300px]">
          Är det här första gången du använder appen, eller har du redan ett synk-konto?
        </p>

        <div className="w-full space-y-3">
          <button
            onClick={() => setStep("info")}
            className="pc-press w-full text-left bg-pc-surface border border-pc-line rounded-[16px] px-5 py-4 flex items-start gap-4"
          >
            <span className="text-[26px] leading-none mt-0.5 shrink-0 text-pc-orange-deep">
              <Ico name="calendarCheck" className="w-7 h-7" />
            </span>
            <div className="flex-1">
              <div className="font-extrabold text-[15px] text-pc-ink leading-tight mb-0.5">
                Ny användare
              </div>
              <div className="text-[12px] text-pc-muted leading-snug">
                Sätt upp appen från början.
              </div>
            </div>
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5 text-pc-muted shrink-0 mt-1"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 18l6-6-6-6" />
            </svg>
          </button>

          <button
            onClick={() => setStep("login")}
            className="pc-press w-full text-left bg-pc-surface border border-pc-line rounded-[16px] px-5 py-4 flex items-start gap-4"
          >
            <span className="text-[26px] leading-none mt-0.5 shrink-0 text-pc-orange-deep">
              <Ico name="cloud" className="w-7 h-7" />
            </span>
            <div className="flex-1">
              <div className="font-extrabold text-[15px] text-pc-ink leading-tight mb-0.5">
                Återkommande användare
              </div>
              <div className="text-[12px] text-pc-muted leading-snug">
                Logga in med ditt användarnamn och din synk-kod.
              </div>
            </div>
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5 text-pc-muted shrink-0 mt-1"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 18l6-6-6-6" />
            </svg>
          </button>

          <a
            href="?demo=1"
            className="block text-center text-[13px] font-bold text-pc-muted underline pt-2"
          >
            Titta runt i en demo först
          </a>
        </div>
      </Screen>
    );

  // ── Step: Login (returning user) ─────────────────────────────
  if (step === "login")
    return (
      <LoginStep
        onBack={() => setStep("welcome")}
        onLogin={(token, state, username, rev) => finishFromLogin(token, state, username, rev)}
      />
    );

  // ── Step: Name + role ────────────────────────────────────────
  if (step === "info")
    return (
      <Screen>
        <Logo />
        <h1 className="text-[28px] font-extrabold tracking-tight text-pc-ink mb-2">Välkommen!</h1>
        <p className="text-[14px] text-pc-muted mb-7 leading-relaxed text-center max-w-[300px]">
          Fyll i ditt namn för att komma igång. Roll är valfritt.
        </p>

        <div className="w-full space-y-3">
          <div>
            <Label>
              Namn <span className="text-pc-orange">*</span>
            </Label>
            <input
              autoFocus
              type="text"
              placeholder="t.ex. Anna Karlsson"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameErr("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && name.trim()) setStep("style");
              }}
              className="ob-input"
            />
            {nameErr && <p className="text-red-500 text-[13px] mt-1 font-semibold">{nameErr}</p>}
          </div>

          <div>
            <Label>
              Roll / avdelning{" "}
              <span className="text-pc-muted font-medium normal-case tracking-normal">
                (valfri)
              </span>
            </Label>
            <input
              type="text"
              placeholder="t.ex. Lager, Kontor, Teknik…"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && name.trim()) setStep("style");
              }}
              className="ob-input"
            />
          </div>

          <button
            onClick={() => {
              if (!name.trim()) {
                setNameErr("Ange ditt namn för att fortsätta.");
                return;
              }
              setStep("style");
            }}
            className="ob-btn-primary w-full"
          >
            Fortsätt →
          </button>
          <button onClick={() => setStep("welcome")} className="ob-btn-ghost w-full">
            ← Tillbaka
          </button>
        </div>
      </Screen>
    );

  // ── Step: Set schedule or skip ───────────────────────────────
  // ── Step: Report style — Stämplare or Justerare ────────────
  if (step === "style")
    return (
      <Screen>
        <StepDots current={1} total={5} />
        <h2 className="text-[24px] font-extrabold tracking-tight text-pc-ink mb-1 text-center">
          Hur vill du rapportera?
        </h2>
        <p className="text-[13px] text-pc-muted mb-7 text-center leading-relaxed">
          Det avgör vad startsidan visar först. Du kan alltid göra båda, och byta under Mer.
        </p>

        <div className="w-full space-y-3" role="radiogroup" aria-label="Hur vill du rapportera?">
          {REPORT_STYLES.map((o) => {
            const on = mode === o.key;
            return (
              <button
                key={o.key}
                role="radio"
                aria-checked={on}
                onClick={() => setMode(o.key)}
                className="pc-press w-full text-left rounded-[16px] px-5 py-4 flex items-start gap-4"
                style={{
                  background: on ? "var(--pc-orange-tint)" : "var(--pc-surface)",
                  border: on ? "2px solid var(--pc-orange)" : "2px solid var(--pc-line)",
                }}
              >
                <span
                  className="text-[26px] leading-none mt-0.5 shrink-0"
                  style={{ color: on ? "var(--pc-orange)" : "var(--pc-muted)" }}
                >
                  <Ico name={o.icon} />
                </span>
                <div className="flex-1">
                  <div className="text-[12px] font-semibold text-pc-muted mb-0.5">{o.role}</div>
                  <div
                    className="font-extrabold text-[16px] leading-tight mb-1"
                    style={{ color: on ? "var(--pc-orange-deep)" : "var(--pc-ink)" }}
                  >
                    {o.title}
                  </div>
                  <div className="text-[12px] text-pc-muted leading-snug">{o.text}</div>
                </div>
              </button>
            );
          })}

          <button onClick={() => setStep("startflex")} className="ob-btn-primary w-full mt-2">
            Fortsätt
          </button>
          <button onClick={() => setStep("info")} className="ob-btn-ghost w-full">
            ← Tillbaka
          </button>
        </div>
      </Screen>
    );

  // ── Step: Flexibel starttid ────────────────────────────────
  if (step === "startflex")
    return (
      <Screen>
        <StepDots current={2} total={5} />
        <h2 className="text-[24px] font-extrabold tracking-tight text-pc-ink mb-1 text-center">
          Hur flexibel är din starttid?
        </h2>
        <p className="text-[13px] text-pc-muted mb-7 text-center leading-relaxed">
          Så långt från schemats start kan du checka in utan att appen frågar. Glömmer du stämpla in
          och klockan är 13 får du välja starttid. Du kan ändra det under Mer.
        </p>

        <div className="w-full space-y-3" role="radiogroup" aria-label="Flexibel starttid">
          {START_FLEX_OPTIONS.map((o) => {
            const on = startFlex === o.min;
            return (
              <button
                key={o.min}
                role="radio"
                aria-checked={on}
                onClick={() => setStartFlex(o.min)}
                className="pc-press w-full text-left rounded-[16px] px-5 py-4"
                style={{
                  background: on ? "var(--pc-orange-tint)" : "var(--pc-surface)",
                  border: on ? "2px solid var(--pc-orange)" : "2px solid var(--pc-line)",
                }}
              >
                <div
                  className="font-extrabold text-[16px] leading-tight mb-1"
                  style={{ color: on ? "var(--pc-orange-deep)" : "var(--pc-ink)" }}
                >
                  {o.label}
                </div>
                <div className="text-[12px] text-pc-muted leading-snug">{o.text}</div>
              </button>
            );
          })}

          <button onClick={() => setStep("choice")} className="ob-btn-primary w-full mt-2">
            Fortsätt
          </button>
          <button onClick={() => setStep("style")} className="ob-btn-ghost w-full">
            ← Tillbaka
          </button>
        </div>
      </Screen>
    );

  if (step === "choice")
    return (
      <Screen>
        <StepDots current={3} total={5} />
        <h2 className="text-[24px] font-extrabold tracking-tight text-pc-ink mb-1 text-center">
          Vill du sätta ditt schema?
        </h2>
        <p className="text-[13px] text-pc-muted mb-7 text-center leading-relaxed">
          Du kan alltid ändra det senare under Mer → Schema.
        </p>

        <div className="w-full space-y-3">
          <button
            onClick={() => setStep("schedule")}
            className="pc-press w-full text-left bg-pc-surface border border-pc-line rounded-[16px] px-5 py-4 flex items-start gap-4"
          >
            <span className="text-[26px] leading-none mt-0.5 shrink-0 text-pc-orange-deep">
              <Ico name="calendar" className="w-7 h-7" />
            </span>
            <div className="flex-1">
              <div className="font-extrabold text-[15px] text-pc-ink leading-tight mb-0.5">
                Anpassa schema
              </div>
              <div className="text-[12px] text-pc-muted leading-snug">
                Sätt arbetstider och lunch per dag.
              </div>
            </div>
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5 text-pc-muted shrink-0 mt-1"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 18l6-6-6-6" />
            </svg>
          </button>

          <button
            onClick={() => {
              setWeeks([DEFAULT_SCHEDULE]);
              setWeekCount(1);
              setStartWeek(1);
              setStep("sync");
            }}
            className="pc-press w-full text-left bg-pc-surface border border-pc-line rounded-[16px] px-5 py-4 flex items-start gap-4"
          >
            <span className="text-[26px] leading-none mt-0.5 shrink-0 text-pc-orange-deep">
              <Ico name="bolt" className="w-7 h-7" />
            </span>
            <div className="flex-1">
              <div className="font-extrabold text-[15px] text-pc-ink leading-tight mb-0.5">
                Hoppa över
              </div>
              <div className="text-[12px] text-pc-muted leading-snug">
                Mån–Fre 08:00–17:00 med 1h lunch (8h/dag, 40h/vecka).
              </div>
            </div>
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5 text-pc-muted shrink-0 mt-1"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 18l6-6-6-6" />
            </svg>
          </button>

          <button onClick={() => setStep("startflex")} className="ob-btn-ghost w-full">
            ← Tillbaka
          </button>
        </div>
      </Screen>
    );

  // ── Step: Schedule editor ────────────────────────────────────
  if (step === "schedule")
    return (
      <Screen scroll>
        <StepDots current={4} total={5} />
        <h2 className="text-[22px] font-extrabold tracking-tight text-pc-ink mb-1 text-center">
          Din arbetsvecka
        </h2>
        <p className="text-[12px] text-pc-muted mb-5 text-center">
          Starttid, sluttid och lunchrast per dag. Jobbar du varannan vecka eller ett längre
          rotationsschema väljer du antal veckor nedan.
        </p>

        <RotationEditor
          weeks={weeks}
          count={weekCount}
          currentWeek={weekCount > 1 ? Math.min(startWeek, weekCount) : null}
          onCountChange={(n) => {
            setWeeks((prev) => {
              const next = [...prev];
              while (next.length < n) next.push(next[0]);
              return next;
            });
            setWeekCount(n);
            setStartWeek(1);
          }}
          onWeekChange={(i, w) => setWeeks((prev) => prev.map((x, j) => (j === i ? w : x)))}
          onCopyFirstToAll={() => setWeeks((prev) => prev.map(() => prev[0]))}
        />

        {weekCount > 1 && (
          <label className="mt-4 w-full flex items-center justify-between gap-3 bg-pc-apricot rounded-[14px] px-4 py-3 border border-pc-line text-[12px] font-bold text-pc-muted">
            <span>Den här veckan är</span>
            <select
              value={startWeek}
              onChange={(e) => setStartWeek(Number(e.target.value))}
              className="shrink-0 rounded-[10px] border border-pc-line bg-pc-surface px-2 py-1.5 text-[14px] font-bold text-pc-ink"
            >
              {Array.from({ length: weekCount }, (_, i) => (
                <option key={i} value={i + 1}>
                  Vecka {i + 1}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="grid grid-cols-2 gap-3 pt-4 w-full">
          <button onClick={() => setStep("choice")} className="ob-btn-ghost">
            ← Tillbaka
          </button>
          <button onClick={() => setStep("sync")} className="ob-btn-primary">
            Nästa →
          </button>
        </div>
      </Screen>
    );

  // ── Step: Sync setup ─────────────────────────────────────────
  if (step === "sync")
    return (
      <SyncStep
        schedule={schedule}
        onBack={() => setStep("choice")}
        onFinish={finish}
        name={name.trim()}
      />
    );

  return null;
}

// ─── Sub-components ───────────────────────────────────────────
function Screen({ children, scroll = false }: { children: React.ReactNode; scroll?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 bg-pc-bg flex flex-col">
      <style>{`
        .ob-fade { animation: obFade 0.4s cubic-bezier(0.16,1,0.3,1); }
        @keyframes obFade { from { opacity:0; transform:translateY(12px); } to { opacity:1; transform:translateY(0); } }
        .pc-press:active { transform: scale(0.96); }
        .pc-press { transition: transform 0.15s; }
        .ob-input {
          width:100%; padding:14px 16px; border-radius:16px;
          border:1.5px solid var(--pc-line); font-size:16px; outline:none;
          background:var(--pc-apricot); font-weight:600; color:var(--pc-ink);
          box-sizing:border-box;
        }
        .ob-input:focus { border-color:var(--pc-orange); background:var(--pc-surface); }
        .ob-btn-primary {
          padding:15px 24px; border-radius:18px; background:var(--pc-orange);
          color:white; font-weight:800; font-size:16px;
          box-shadow:0 8px 24px -8px rgb(var(--pc-orange-rgb) / 0.55);
          transition:transform 0.15s;
        }
        .ob-btn-primary:active { transform:scale(0.97); }
        .ob-btn-primary:disabled { background:var(--pc-line-2); color:var(--pc-sand); box-shadow:none; }
        .ob-btn-ghost {
          padding:12px 24px; border-radius:16px; background:transparent;
          color:var(--pc-muted); font-weight:600; font-size:14px;
          transition:transform 0.15s;
        }
        .ob-btn-ghost:active { transform:scale(0.97); }
      `}</style>
      <div
        className="mx-auto w-full max-w-[480px] flex flex-col flex-1 items-center px-5 pb-10 ob-fade"
        style={{ overflowY: scroll ? "auto" : "hidden", overflowX: "hidden" }}
      >
        <div className="h-[env(safe-area-inset-top,0px)]" />
        <div className="flex flex-col items-center w-full mt-8 flex-1">{children}</div>
        <div className="h-[env(safe-area-inset-bottom,0px)]" />
      </div>
    </div>
  );
}

function Logo() {
  return (
    <div className="flex flex-col items-center mb-5">
      <div className="w-16 h-16 rounded-3xl bg-pc-orange flex items-center justify-center mb-4">
        <svg
          viewBox="0 0 24 24"
          className="w-8 h-8 text-white"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      </div>
      <div className="text-[12px] font-semibold text-pc-muted">Tidrapport</div>
    </div>
  );
}

function StepDots({ current, total }: { current: number; total: number }) {
  return (
    <div className="flex gap-1.5 mb-5">
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className="h-1.5 rounded-full transition-all"
          style={{
            width: i + 1 === current ? 20 : 6,
            background: i + 1 <= current ? "var(--pc-orange)" : "var(--pc-line)",
          }}
        />
      ))}
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <div className="text-[12px] font-semibold text-pc-muted mb-2">{children}</div>;
}

function LoginStep({
  onBack,
  onLogin,
}: {
  onBack: () => void;
  onLogin: (token: string, state: SyncState | null, username: string, rev: number) => void;
}) {
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");

  const inputStyle: React.CSSProperties = {
    width: "100%",
    boxSizing: "border-box",
    padding: "14px 16px",
    borderRadius: "16px",
    border: "1.5px solid var(--pc-line)",
    fontSize: "16px",
    outline: "none",
    background: "var(--pc-apricot)",
    fontWeight: 600,
    color: "var(--pc-ink)",
    marginBottom: "14px",
  };

  async function handleLogin() {
    if (!username) {
      setErr("Ange ditt användarnamn.");
      return;
    }
    if (!secret) {
      setErr("Ange din synk-kod.");
      return;
    }
    setLoading(true);
    setErr("");
    try {
      const { token, state, updatedAt } = await syncLogin(username, secret);
      if (!state) {
        setErr("Inga sparade data hittades. Skapa ett nytt konto istället.");
        setLoading(false);
        return;
      }
      onLogin(token, state, username, updatedAt);
    } catch (e) {
      setErr((e as Error).message);
      setLoading(false);
    }
  }

  return (
    <Screen>
      <Logo />
      <h2 className="text-[24px] font-extrabold tracking-tight text-pc-ink mb-1 text-center">
        Logga in
      </h2>
      <p className="text-[13px] text-pc-muted mb-7 text-center leading-relaxed">
        Ange ditt användarnamn och din synk-kod för att hämta dina data.
      </p>

      <div className="w-full">
        <Label>
          Användarnamn <span className="text-pc-orange">*</span>
        </Label>
        <input
          autoFocus
          type="text"
          placeholder="t.ex. carl eller carl2"
          value={username}
          onChange={(e) => {
            setUsername(e.target.value);
            setErr("");
          }}
          className="ob-input"
          style={inputStyle}
          autoCapitalize="none"
          autoCorrect="off"
        />
        <Label>
          Synk-kod <span className="text-pc-orange">*</span>
        </Label>
        <input
          type="password"
          placeholder="Din synk-kod"
          value={secret}
          onChange={(e) => {
            setSecret(e.target.value);
            setErr("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && username && secret) handleLogin();
          }}
          className="ob-input"
          style={inputStyle}
        />
        {err && <p className="text-red-500 text-[13px] mb-3 font-semibold">{err}</p>}

        <button
          onClick={handleLogin}
          disabled={loading}
          className="ob-btn-primary w-full"
          style={
            loading
              ? { background: "var(--pc-line-2)", color: "var(--pc-sand)", boxShadow: "none" }
              : undefined
          }
        >
          {loading ? "Loggar in…" : "Logga in →"}
        </button>
        <button onClick={onBack} className="ob-btn-ghost w-full mt-1">
          ← Tillbaka
        </button>
      </div>
    </Screen>
  );
}

type SyncSubStep = "choose" | "create" | "restore" | "phone" | "phone_code";

function SyncStep({
  schedule,
  onBack,
  onFinish,
  name,
}: {
  schedule: WeekSchedule;
  onBack: () => void;
  onFinish: (
    sched: WeekSchedule,
    token?: string,
    username?: string,
    state?: SyncState,
    rev?: number,
  ) => void;
  name: string;
}) {
  void name;
  const [sub, setSub] = useState<SyncSubStep>("choose");
  const [username, setUsername] = useState("");
  const [secret, setSecret] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  // Held after successful create, before phone step resolves
  const [createdToken, setCreatedToken] = useState("");
  // Phone sub-step state
  const [phoneInput, setPhoneInput] = useState("");
  const [phoneCode, setPhoneCode] = useState("");

  const inputStyle: React.CSSProperties = {
    width: "100%",
    boxSizing: "border-box",
    padding: "14px 16px",
    borderRadius: "16px",
    border: "1.5px solid var(--pc-line)",
    fontSize: "16px",
    outline: "none",
    background: "var(--pc-apricot)",
    fontWeight: 600,
    color: "var(--pc-ink)",
    marginBottom: "14px",
  };

  if (sub === "choose")
    return (
      <Screen>
        <StepDots current={5} total={5} />
        <h2 className="text-[24px] font-extrabold tracking-tight text-pc-ink mb-1 text-center">
          Synkronisera enheter
        </h2>
        <p className="text-[13px] text-pc-muted mb-7 text-center leading-relaxed">
          Synka data mellan dina enheter med en hemlig kod. Ingen e-post eller konto krävs.
        </p>

        <div className="w-full space-y-3">
          <button
            onClick={() => setSub("create")}
            className="pc-press w-full text-left bg-pc-surface border border-pc-line rounded-[16px] px-5 py-4 flex items-start gap-4"
          >
            <span className="text-[26px] leading-none mt-0.5 shrink-0 text-pc-orange-deep">
              <Ico name="key" className="w-7 h-7" />
            </span>
            <div className="flex-1">
              <div className="font-extrabold text-[15px] text-pc-ink leading-tight mb-0.5">
                Skapa ny synk-kod
              </div>
              <div className="text-[12px] text-pc-muted leading-snug">
                Välj en hemlig kod för att synka till fler enheter.
              </div>
            </div>
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5 text-pc-muted shrink-0 mt-1"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 18l6-6-6-6" />
            </svg>
          </button>

          <button
            onClick={() => setSub("restore")}
            className="pc-press w-full text-left bg-pc-surface border border-pc-line rounded-[16px] px-5 py-4 flex items-start gap-4"
          >
            <span className="text-[26px] leading-none mt-0.5 shrink-0 text-pc-orange-deep">
              <Ico name="cloud" className="w-7 h-7" />
            </span>
            <div className="flex-1">
              <div className="font-extrabold text-[15px] text-pc-ink leading-tight mb-0.5">
                Återställ från annan enhet
              </div>
              <div className="text-[12px] text-pc-muted leading-snug">
                Jag har redan en synk-kod och vill hämta min data.
              </div>
            </div>
            <svg
              viewBox="0 0 24 24"
              className="w-5 h-5 text-pc-muted shrink-0 mt-1"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 18l6-6-6-6" />
            </svg>
          </button>

          <button onClick={() => onFinish(schedule)} className="ob-btn-ghost w-full">
            Hoppa över
          </button>

          <button onClick={onBack} className="ob-btn-ghost w-full">
            ← Tillbaka
          </button>
        </div>
      </Screen>
    );

  if (sub === "create") {
    async function handleCreate() {
      if (!/^[a-zA-Z0-9_-]{3,20}$/.test(username)) {
        setErr("Användarnamnet måste vara 3–20 tecken (a–z, 0–9, _ eller -).");
        return;
      }
      if (secret.length < 6) {
        setErr("Minst 6 tecken i synk-koden.");
        return;
      }
      if (secret !== confirm) {
        setErr("Koderna matchar inte.");
        return;
      }
      setLoading(true);
      setErr("");
      try {
        const { token } = await syncRegister(username, secret);
        setCreatedToken(token);
        setSub("phone");
      } catch (e) {
        setErr((e as Error).message);
      } finally {
        setLoading(false);
      }
    }

    return (
      <Screen>
        <StepDots current={5} total={5} />
        <h2 className="text-[22px] font-extrabold tracking-tight text-pc-ink mb-1 text-center">
          Skapa synk-konto
        </h2>
        <p className="text-[13px] text-pc-muted mb-6 text-center leading-relaxed">
          Välj ett unikt användarnamn och en hemlig kod. Du behöver dem på alla dina enheter.
        </p>

        <div className="w-full">
          <Label>
            Användarnamn <span className="text-pc-orange">*</span>
          </Label>
          <input
            type="text"
            placeholder="t.ex. carl eller carl2"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setErr("");
            }}
            className="ob-input"
            style={inputStyle}
            autoCapitalize="none"
            autoCorrect="off"
          />
          <Label>
            Synk-kod <span className="text-pc-orange">*</span>
          </Label>
          <input
            type="password"
            placeholder="Minst 6 tecken"
            value={secret}
            onChange={(e) => {
              setSecret(e.target.value);
              setErr("");
            }}
            className="ob-input"
            style={inputStyle}
          />
          <Label>
            Bekräfta synk-koden <span className="text-pc-orange">*</span>
          </Label>
          <input
            type="password"
            placeholder="Upprepa koden"
            value={confirm}
            onChange={(e) => {
              setConfirm(e.target.value);
              setErr("");
            }}
            className="ob-input"
            style={inputStyle}
          />
          {err && <p className="text-red-500 text-[13px] mb-3 font-semibold">{err}</p>}

          <button
            onClick={handleCreate}
            disabled={loading}
            className="ob-btn-primary w-full"
            style={
              loading
                ? { background: "var(--pc-line-2)", color: "var(--pc-sand)", boxShadow: "none" }
                : undefined
            }
          >
            {loading ? "Skapar…" : "Skapa konto →"}
          </button>
          <button
            onClick={() => {
              setSub("choose");
              setErr("");
              setUsername("");
              setSecret("");
              setConfirm("");
            }}
            className="ob-btn-ghost w-full mt-1"
          >
            ← Tillbaka
          </button>
        </div>
      </Screen>
    );
  }

  if (sub === "restore") {
    async function handleRestore() {
      if (!username) {
        setErr("Ange ditt användarnamn.");
        return;
      }
      if (!secret) {
        setErr("Ange din synk-kod.");
        return;
      }
      setLoading(true);
      setErr("");
      try {
        const { token, state, updatedAt } = await syncLogin(username, secret);
        if (!state) {
          setErr(
            "Inloggningen fungerade, men det finns inga data i molnet ännu. Öppna appen på din andra enhet och försök igen.",
          );
          return;
        }
        onFinish((state.schedule as WeekSchedule) ?? schedule, token, username, state, updatedAt);
      } catch (e) {
        setErr((e as Error).message);
      } finally {
        setLoading(false);
      }
    }

    return (
      <Screen>
        <StepDots current={5} total={5} />
        <h2 className="text-[22px] font-extrabold tracking-tight text-pc-ink mb-1 text-center">
          Återställ från synk
        </h2>
        <p className="text-[13px] text-pc-muted mb-6 text-center leading-relaxed">
          Ange det användarnamn och den synk-kod du skapade på din andra enhet.
        </p>

        <div className="w-full">
          <Label>Användarnamn</Label>
          <input
            type="text"
            placeholder="t.ex. carl eller carl2"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setErr("");
            }}
            className="ob-input"
            style={inputStyle}
            autoCapitalize="none"
            autoCorrect="off"
          />
          <Label>Synk-kod</Label>
          <input
            type="password"
            placeholder="Din synk-kod"
            value={secret}
            onChange={(e) => {
              setSecret(e.target.value);
              setErr("");
            }}
            className="ob-input"
            style={inputStyle}
          />
          {err && <p className="text-red-500 text-[13px] mb-3 font-semibold">{err}</p>}

          <button
            onClick={handleRestore}
            disabled={loading}
            className="ob-btn-primary w-full"
            style={
              loading
                ? { background: "var(--pc-line-2)", color: "var(--pc-sand)", boxShadow: "none" }
                : undefined
            }
          >
            {loading ? "Hämtar data…" : "Återställ →"}
          </button>
          <button
            onClick={() => {
              setSub("choose");
              setErr("");
              setUsername("");
              setSecret("");
            }}
            className="ob-btn-ghost w-full mt-1"
          >
            ← Tillbaka
          </button>
        </div>
      </Screen>
    );
  }

  if (sub === "phone") {
    async function handlePhoneSend() {
      const phone = phoneInput.trim();
      if (!phone) {
        setErr("Ange ditt mobilnummer.");
        return;
      }
      setLoading(true);
      setErr("");
      try {
        await syncSendPhoneCode(createdToken, phone);
        setSub("phone_code");
      } catch (e) {
        setErr((e as Error).message);
      } finally {
        setLoading(false);
      }
    }

    return (
      <Screen>
        <StepDots current={5} total={5} />
        <RecoveryKeySheet />
        <h2 className="text-[22px] font-extrabold tracking-tight text-pc-ink mb-1 text-center">
          Återhämtningsnummer
        </h2>
        <p className="text-[13px] text-pc-muted mb-6 text-center leading-relaxed">
          Valfritt men rekommenderat: lägg till ditt mobilnummer för att kunna återhämta ditt konto
          via SMS om du glömmer din synk-kod.
        </p>

        <div className="w-full">
          <Label>
            Mobilnummer{" "}
            <span className="text-pc-muted font-medium normal-case tracking-normal">
              (valfritt)
            </span>
          </Label>
          <input
            type="tel"
            placeholder="t.ex. 0701234567"
            value={phoneInput}
            onChange={(e) => {
              setPhoneInput(e.target.value);
              setErr("");
            }}
            className="ob-input"
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "14px 16px",
              borderRadius: "16px",
              border: "1.5px solid var(--pc-line)",
              fontSize: "16px",
              outline: "none",
              background: "var(--pc-apricot)",
              fontWeight: 600,
              color: "var(--pc-ink)",
              marginBottom: "14px",
            }}
          />
          {err && <p className="text-red-500 text-[13px] mb-3 font-semibold">{err}</p>}

          <button
            onClick={handlePhoneSend}
            disabled={loading}
            className="ob-btn-primary w-full"
            style={
              loading
                ? { background: "var(--pc-line-2)", color: "var(--pc-sand)", boxShadow: "none" }
                : undefined
            }
          >
            {loading ? "Skickar…" : "Skicka verifieringskod →"}
          </button>
          <button
            onClick={() => onFinish(schedule, createdToken, username)}
            className="ob-btn-ghost w-full mt-1"
          >
            Hoppa över
          </button>
        </div>
      </Screen>
    );
  }

  if (sub === "phone_code") {
    async function handlePhoneVerify() {
      const code = phoneCode.trim();
      if (code.length !== 6) {
        setErr("Koden är 6 siffror.");
        return;
      }
      setLoading(true);
      setErr("");
      try {
        await syncVerifyPhone(createdToken, phoneInput.trim(), code);
        // Save phone locally
        const digits = phoneInput.trim().replace(/\D/g, "");
        const e164 = digits.startsWith("46")
          ? "+" + digits
          : digits.startsWith("0")
            ? "+46" + digits.slice(1)
            : "+" + digits;
        localStorage.setItem(SYNC_PHONE_KEY, e164);
        onFinish(schedule, createdToken, username);
      } catch (e) {
        setErr((e as Error).message);
      } finally {
        setLoading(false);
      }
    }

    return (
      <Screen>
        <StepDots current={5} total={5} />
        <h2 className="text-[22px] font-extrabold tracking-tight text-pc-ink mb-1 text-center">
          Bekräfta nummer
        </h2>
        <p className="text-[13px] text-pc-muted mb-6 text-center leading-relaxed">
          En 6-siffrig kod skickades till <span className="font-semibold">{phoneInput}</span>.
        </p>

        <div className="w-full">
          <Label>Verifieringskod</Label>
          <input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={6}
            placeholder="123456"
            value={phoneCode}
            onChange={(e) => {
              setPhoneCode(e.target.value.replace(/\D/g, ""));
              setErr("");
            }}
            className="ob-input"
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: "14px 16px",
              borderRadius: "16px",
              border: "1.5px solid var(--pc-line)",
              fontSize: "16px",
              outline: "none",
              background: "var(--pc-apricot)",
              fontWeight: 600,
              color: "var(--pc-ink)",
              marginBottom: "14px",
              letterSpacing: "0.25em",
            }}
          />
          {err && <p className="text-red-500 text-[13px] mb-3 font-semibold">{err}</p>}

          <button
            onClick={handlePhoneVerify}
            disabled={loading}
            className="ob-btn-primary w-full"
            style={
              loading
                ? { background: "var(--pc-line-2)", color: "var(--pc-sand)", boxShadow: "none" }
                : undefined
            }
          >
            {loading ? "Verifierar…" : "Bekräfta →"}
          </button>
          <button
            onClick={() => {
              setSub("phone");
              setPhoneCode("");
              setErr("");
            }}
            className="ob-btn-ghost w-full mt-1"
          >
            ← Tillbaka
          </button>
          <button
            onClick={() => onFinish(schedule, createdToken, username)}
            className="ob-btn-ghost w-full"
          >
            Hoppa över
          </button>
        </div>
      </Screen>
    );
  }

  return null;
}
