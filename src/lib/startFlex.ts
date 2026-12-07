/**
 * "Flexibel starttid": how far from the scheduled start a check-in may be before
 * the app asks "stämmer det, eller vill du sätta starttid?".
 *
 * Fixed at one hour (`START_FLEX_MIN`); a hidden `?startflex=` link can override it per
 * device (`START_FLEX_KEY`, never synced). Only the first check-in of a day is checked: after
 * lunch (a second session) nobody wants a question. The check never changes flex;
 * it only decides whether to ask before a session starts at the current time.
 */
import { isYmd } from "./dates";
import type { DayConfig } from "./schedule";
import { parseHm } from "./timeField";

/** Fixed for everyone: ask when the first check-in is more than an hour from the schedule. */
export const START_FLEX_MIN = 60;

/** Device-local override (never synced), set with the hidden `?startflex=<minutes>` link. */
export const START_FLEX_KEY = "min-tid-startflex";

const MAX_START_FLEX_MIN = 360;

/** A stored or typed value → whole minutes 0–360, or undefined when it is junk. */
export function validStartFlex(v: unknown): number | undefined {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n)) return undefined;
  const r = Math.round(n);
  return r >= 0 && r <= MAX_START_FLEX_MIN ? r : undefined;
}

/** The window in use on this device: the stored override, else the fixed hour. */
export function readStartFlexMin(): number {
  try {
    return validStartFlex(localStorage.getItem(START_FLEX_KEY)) ?? START_FLEX_MIN;
  } catch {
    return START_FLEX_MIN;
  }
}

/**
 * Hidden setting: `?startflex=30` (minutes; 0 = never ask; `default` = back to the fixed hour)
 * is stored on this device and stripped from the address bar. Returns the new window, or
 * null when the address has no such parameter. Call once on mount.
 */
export function consumeStartFlexFromUrl(): number | null {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("startflex");
  if (raw === null) return null;
  params.delete("startflex");
  const rest = params.toString();
  window.history.replaceState(
    null,
    "",
    window.location.pathname + (rest ? `?${rest}` : "") + window.location.hash,
  );
  try {
    if (raw === "default") {
      localStorage.removeItem(START_FLEX_KEY);
      return START_FLEX_MIN;
    }
    const v = validStartFlex(raw);
    if (v === undefined) return null;
    localStorage.setItem(START_FLEX_KEY, String(v));
    return v;
  } catch {
    return null;
  }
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
  const start = parseHm(cfg.startTime);
  if (!start || !isYmd(date)) return null;
  const [y, mo, d] = date.split("-").map(Number);
  const scheduledStartMs = new Date(y, mo - 1, d, start.h, start.m).getTime();
  const diffMin = (nowMs - scheduledStartMs) / 60000;
  if (Math.abs(diffMin) <= flexMin) return null;
  return {
    kind: diffMin > 0 ? "late" : "early",
    scheduledStartMs,
    scheduledStart: cfg.startTime,
  };
}
