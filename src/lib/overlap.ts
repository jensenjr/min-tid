/** Sessions whose times lie on top of each other. An open session lasts until `now`. */
import type { Session } from "./types";

const minute = (ms: number) => Math.floor(ms / 60_000);

export function sessionSpan(s: Session, now: number): [number, number] {
  const start = minute(s.checkIn);
  return [start, Math.max(start, minute(s.checkOut ?? now))];
}

/** Every other session that shares at least one minute with `s`. Touching ends are fine. */
export function overlapping(s: Session, sessions: Session[], now: number): Session[] {
  const [a, b] = sessionSpan(s, now);
  return sessions.filter((o) => {
    if (o.id === s.id) return false;
    const [c, d] = sessionSpan(o, now);
    return a < d && c < b;
  });
}

/** Overlapping intervals merged, so no minute is counted twice. Sorted by start. */
export function sessionBlocks(sessions: Session[], now: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of sessions.map((s) => sessionSpan(s, now)).sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && a < last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
