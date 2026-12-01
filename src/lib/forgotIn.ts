/**
 * "Glömde checka in": the user forgot to check in and wants to check out now.
 * The day is taken to have started at the schedule's start time, so the session
 * is schedule start → now. Flex is still left to evaluateDay (lunch and break
 * rules apply as for any single session).
 */
import { parseHm } from "./timeField";
import type { Session } from "./types";

/** Shorter than this is not worth a session (matches the short-punch guard in spirit). */
const MIN_SESSION_MS = 5 * 60 * 1000;

/** The session from the scheduled start on `date` to `nowMs`, or null if there is none to make. */
export function sessionFromScheduleStart(
  date: string,
  startTime: string,
  nowMs: number,
  id: string,
): Session | null {
  const t = parseHm(startTime);
  const [y, mo, d] = date.split("-").map(Number);
  if (!t || !y || !mo || !d) return null;
  const checkIn = new Date(y, mo - 1, d, t.h, t.m).getTime();
  if (nowMs - checkIn < MIN_SESSION_MS) return null;
  return { id, checkIn, checkOut: nowMs, manual: true };
}
