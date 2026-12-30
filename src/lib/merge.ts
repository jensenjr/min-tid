/**
 * Three-way merge for sync. `base` is the last state this device and the server agreed on,
 * so we can tell who actually changed an entry: the side that did wins, deletions included.
 * Only when both changed the same entry is there a real conflict; then the local edit wins,
 * except that a checked-out session always beats the same session still open.
 */
import type { SyncState } from "./sync";

export const SYNC_BASE_KEY = "sync_base";

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** Deep equality that ignores key order and treats a missing key like `undefined`. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((v, i) => sameValue(v, b[i]));
  }
  if (!isObj(a) || !isObj(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => sameValue(a[k], b[k]));
}

const isOpenSession = (v: unknown) => isObj(v) && "checkIn" in v && v.checkOut === undefined;
const isClosedSession = (v: unknown) => isObj(v) && "checkIn" in v && v.checkOut !== undefined;

function pick(base: unknown, server: unknown, local: unknown): unknown {
  if (sameValue(local, base)) return server;
  if (sameValue(server, base)) return local;
  if (isOpenSession(local) && isClosedSession(server)) return server;
  return local;
}

function mergeRecord(base: unknown, server: unknown, local: unknown): Obj {
  const b = isObj(base) ? base : {};
  const s = isObj(server) ? server : {};
  const l = isObj(local) ? local : {};
  const out: Obj = {};
  for (const k of new Set([...Object.keys(s), ...Object.keys(l)])) {
    const v = pick(b[k], s[k], l[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}

const byId = (e: Obj) => String(e.id);

/** The lists in SyncState, with what identifies an entry and (where it matters) the order. */
const LISTS: Record<string, { key: (e: Obj) => string; order?: (e: Obj) => string | number }> = {
  sessions: { key: byId, order: (e) => e.checkIn as number },
  absences: { key: byId },
  expenses: { key: byId },
  travel: { key: byId },
  flexAdjustments: { key: byId, order: (e) => e.date as string },
  tripPresets: { key: byId },
  expensePresets: { key: byId },
  schedules: { key: (e) => String(e.validFrom), order: (e) => e.validFrom as string },
  auditLog: { key: (e) => `${e.at}|${e.action}|${e.month}`, order: (e) => String(e.at) },
};

const RECORDS = ["scheduleExceptions", "confirmedDays", "lockedMonths", "dayAdjustments"];

function mergeList(
  spec: (typeof LISTS)[string],
  base: unknown,
  server: unknown,
  local: unknown,
): unknown[] {
  const index = (v: unknown) =>
    Object.fromEntries(
      (Array.isArray(v) ? v.filter(isObj) : []).map((e) => [spec.key(e), e] as const),
    );
  const out = Object.values(mergeRecord(index(base), index(server), index(local))) as Obj[];
  const { order } = spec;
  if (order) out.sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
  return out;
}

export function mergeThreeWay(base: SyncState, server: SyncState, local: SyncState): SyncState {
  const [b, s, l] = [base, server, local] as unknown as Obj[];
  const out: Obj = {};
  for (const k of new Set([...Object.keys(s), ...Object.keys(l)])) {
    if (LISTS[k]) out[k] = mergeList(LISTS[k], b[k], s[k], l[k]);
    else if (RECORDS.includes(k)) out[k] = mergeRecord(b[k], s[k], l[k]);
    else out[k] = pick(b[k], s[k], l[k]);
  }
  return out as unknown as SyncState;
}

export function loadSyncBase(): SyncState | null {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SYNC_BASE_KEY) ?? "null");
    return isObj(v) ? (v as unknown as SyncState) : null;
  } catch {
    return null;
  }
}

export function saveSyncBase(state: SyncState | null) {
  try {
    if (state) localStorage.setItem(SYNC_BASE_KEY, JSON.stringify(state));
    else localStorage.removeItem(SYNC_BASE_KEY);
  } catch {
    // Storage full: a stale base is worse than none.
    try {
      localStorage.removeItem(SYNC_BASE_KEY);
    } catch {
      /* ignore */
    }
  }
}
