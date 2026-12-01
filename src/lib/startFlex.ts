/**
 * "Flexibel starttid": how far from the scheduled start a check-in may be before
 * the app asks "stämmer det, eller vill du sätta starttid?".
 *
 * Stored as `AppState.startFlexMin` (minutes, 0 = off). Chosen in onboarding and in
 * Mer → "Flexibel starttid". Only the first check-in of a day is checked: after
 * lunch (a second session) nobody wants a question. The check never changes flex;
 * it only decides whether to ask before a session starts at the current time.
 */
import type { DayConfig } from "./schedule";

/** The choices offered in onboarding and Mer (0 = never ask). */
export const START_FLEX_OPTIONS: { min: number; label: string; text: string }[] = [
  { min: 0, label: "Fråga aldrig", text: "Du stämplar in när du vill, utan fråga." },
  { min: 15, label: "±15 minuter", text: "För dig som börjar nästan på minuten." },
  { min: 30, label: "±30 minuter", text: "En halvtimme före eller efter schemats start." },
  { min: 60, label: "±1 timme", text: "En timme före eller efter schemats start." },
  { min: 120, label: "±2 timmar", text: "Väldigt flexibel start." },
];

/** What new users start with (onboarding pre-selects it). Existing users stay at 0. */
export const DEFAULT_START_FLEX_MIN = 60;

const MAX_START_FLEX_MIN = 360;

/** A stored or synced value → whole minutes 0–360, or undefined when it is junk. */
export function validStartFlex(v: unknown): number | undefined {
  if (typeof v !== "number" || !Number.isFinite(v)) return undefined;
  const n = Math.round(v);
  return n >= 0 && n <= MAX_START_FLEX_MIN ? n : undefined;
}

/** "±1 timme" / "Fråga aldrig": the subtitle of the Mer row. */
export function startFlexLabel(min: number): string {
  const hit = START_FLEX_OPTIONS.find((o) => o.min === min);
  if (hit) return hit.label;
  if (min <= 0) return "Fråga aldrig";
  return min % 60 === 0 ? `±${min / 60} h` : `±${min} min`;
}

export type StartCheck = {
  /** "late": after the window; "early": before it. */
  kind: "late" | "early";
  /** The scheduled start today as a timestamp (local wall clock). */
  scheduledStartMs: number;
  /** HH:MM of the scheduled start. */
  scheduledStart: string;
};

/**
 * Should a check-in at `nowMs` ask for a start time? Returns null (just punch in) when
 * the setting is off, the day has no schedule, a session already exists today, or the
 * time is within `flexMin` minutes either side of the scheduled start.
 */
export function startFlexCheck(input: {
  flexMin: number;
  cfg: Pick<DayConfig, "active" | "startTime">;
  /** Local day key of `nowMs`, YYYY-MM-DD. */
  date: string;
  nowMs: number;
  /** A session (open or finished) already belongs to today: not the first check-in. */
  hasSessionToday: boolean;
}): StartCheck | null {
  const { flexMin, cfg, date, nowMs, hasSessionToday } = input;
  if (flexMin <= 0 || !cfg.active || hasSessionToday) return null;
  const m = /^(\d{2}):(\d{2})$/.exec(cfg.startTime);
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m || !d) return null;
  const scheduledStartMs = new Date(
    Number(d[1]),
    Number(d[2]) - 1,
    Number(d[3]),
    Number(m[1]),
    Number(m[2]),
    0,
    0,
  ).getTime();
  const diffMin = (nowMs - scheduledStartMs) / 60000;
  if (Math.abs(diffMin) <= flexMin) return null;
  return {
    kind: diffMin > 0 ? "late" : "early",
    scheduledStartMs,
    scheduledStart: cfg.startTime,
  };
}
