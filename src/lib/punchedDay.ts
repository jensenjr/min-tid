// "Justera dag" on a day that already has punches should start from what was punched, not from
// the schedule: otherwise saving the sheet to add a missing lunch silently replaces the real
// start and end with the schedule's. This turns a day's sessions into the sheet's first values.
import { hmLocal } from "./dates";
import type { Session } from "./types";

export type PunchedDay = {
  start: string;
  /** Unset while a session is still open, or when the day runs past midnight. */
  end?: string;
  /** Registered break, else the time stamped out between sessions (e.g. over lunch). */
  breakMin?: number;
};

export function punchedDay(sessions: Session[]): PunchedDay | null {
  if (sessions.length === 0) return null;
  const sorted = [...sessions].sort((a, b) => a.checkIn - b.checkIn);
  const start = hmLocal(sorted[0].checkIn);
  if (sorted.some((s) => s.checkOut === null)) return { start };

  const lastOut = Math.max(...sorted.map((s) => s.checkOut as number));
  const end = hmLocal(lastOut);
  if (end <= start) return { start };

  const registered = sorted.reduce((sum, s) => sum + Math.max(0, s.breakMinutes ?? 0), 0);
  let breakMin: number | undefined = registered > 0 ? Math.round(registered) : undefined;
  if (breakMin === undefined) {
    let gap = 0;
    for (let i = 1; i < sorted.length; i++) {
      gap += Math.max(0, (sorted[i].checkIn - (sorted[i - 1].checkOut as number)) / 60000);
    }
    if (gap >= 1) breakMin = Math.round(gap);
  }
  return { start, end, ...(breakMin !== undefined ? { breakMin } : {}) };
}
