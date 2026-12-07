/**
 * "Stämpla ut" without having checked in: the user says when they started and the
 * session runs from then to now. Flex is still left to evaluateDay (lunch and break
 * rules apply as for any single session).
 */
import { isYmd } from "./dates";
import { parseHm } from "./timeField";
import type { Session } from "./types";

/** Shorter than this is not worth a session (matches the short-punch guard in spirit). */
export const MIN_SESSION_MS = 5 * 60 * 1000;

/** "HH:MM" on local day `date` as a timestamp, or null if either is not valid. */
export function timeOnDate(date: string, hm: string): number | null {
  const t = parseHm(hm);
  if (!t || !isYmd(date)) return null;
  const [y, mo, d] = date.split("-").map(Number);
  return new Date(y, mo - 1, d, t.h, t.m).getTime();
}

/** The manual session from `startMs` to `nowMs`, or null when it would be under 5 minutes or negative. */
export function sessionUntilNow(startMs: number, nowMs: number, id: string): Session | null {
  if (!Number.isFinite(startMs) || nowMs - startMs < MIN_SESSION_MS) return null;
  return { id, checkIn: startMs, checkOut: nowMs, manual: true };
}
