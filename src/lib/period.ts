// Periods of days for the calendar's "Välj" mode: turn a set of day keys into "4 nov – 6 nov, 10 nov"
// and read such text back. Pure (no React). Day keys are local YYYY-MM-DD strings, so all day
// arithmetic goes through addDaysStr (DST-safe), never through Date maths on instants.
import { addDaysStr } from "./schedule";

/** An inclusive run of calendar days. */
export type Period = { from: string; to: string };

/** One period is never longer than this (guards a typo like 2026 → 2062 from selecting decades). */
export const MAX_PERIOD_DAYS = 400;

const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "maj",
  "jun",
  "jul",
  "aug",
  "sep",
  "okt",
  "nov",
  "dec",
] as const;
const MON = MONTHS.join("|");

/** Inclusive day keys between two days, in either order (at most `max`). */
export function rangeDays(a: string, b: string, max = MAX_PERIOD_DAYS): string[] {
  const [from, to] = a <= b ? [a, b] : [b, a];
  const out: string[] = [];
  for (let d = from; d <= to && out.length < max; d = addDaysStr(d, 1)) out.push(d);
  return out;
}

/** Day keys (any order, duplicates allowed) → runs of consecutive calendar days, oldest first. */
export function daysToPeriods(days: Iterable<string>): Period[] {
  const out: Period[] = [];
  for (const d of [...new Set(days)].sort()) {
    const last = out[out.length - 1];
    if (last && addDaysStr(last.to, 1) === d) last.to = d;
    else out.push({ from: d, to: d });
  }
  return out;
}

function fmtDay(day: string, refYear: number, forceYear: boolean): string {
  const [y, m, d] = day.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}${forceYear || y !== refYear ? ` ${y}` : ""}`;
}

/**
 * "4 nov – 6 nov, 10 nov". The year is only written when it is not `refYear`, and on both ends of
 * a period that crosses New Year (so the text reads back the same way, see parsePeriods).
 */
export function formatPeriods(periods: Period[], refYear: number): string {
  return periods
    .map((p) => {
      if (p.from === p.to) return fmtDay(p.from, refYear, false);
      const crossesYear = p.from.slice(0, 4) !== p.to.slice(0, 4);
      return `${fmtDay(p.from, refYear, crossesYear)} – ${fmtDay(p.to, refYear, crossesYear)}`;
    })
    .join(", ");
}

/** The days of the periods (sorted, no duplicates) minus those `isLocked` refuses; `locked` counts those. */
export function periodsToDays(
  periods: Period[],
  isLocked: (day: string) => boolean,
): { days: string[]; locked: number } {
  const seen = new Set<string>();
  const days: string[] = [];
  let locked = 0;
  for (const p of periods) {
    for (const d of rangeDays(p.from, p.to)) {
      if (seen.has(d)) continue;
      seen.add(d);
      if (isLocked(d)) locked++;
      else days.push(d);
    }
  }
  return { days: days.sort(), locked };
}

// ─── Parsing ──────────────────────────────────────────────────

type Tok = { y: number | null; m: number; d: number; raw: string };

// A date: 2026-11-04 · 4/11 · 4.11 · 4/11/2026 · 4 nov · 4 november 2026
const TOKEN_RE = new RegExp(
  [
    String.raw`(\d{4})-(\d{1,2})-(\d{1,2})`,
    String.raw`(\d{1,2})\s*[/.]\s*(\d{1,2})(?:\s*[/.]\s*(\d{4}))?`,
    String.raw`(\d{1,2})\.?\s*(${MON})[a-zåäö]*\.?(?:\s+(\d{4}))?`,
  ].join("|"),
  "gi",
);
// "4–6 nov": two days of the same month.
const SHORT_RANGE_RE = new RegExp(
  String.raw`^\s*(\d{1,2})\s*(?:[–—-]|till)\s*(\d{1,2})\s*\.?\s*(${MON})[a-zåäö]*\.?(?:\s+(\d{4}))?\s*$`,
  "i",
);
// What is left of a chunk once its dates are replaced by "#": one date, or two with a dash/"till".
const SKELETON_RE = /^\s*#\.?(?:\s*(?:[–—-]|->|→|till|tom|t\.o\.m\.?)\s*#\.?)?\s*$/i;

const monthOf = (name: string) => MONTHS.indexOf(name.toLowerCase() as (typeof MONTHS)[number]) + 1;

function toTok(m: RegExpMatchArray): Tok {
  if (m[1]) return { y: +m[1], m: +m[2], d: +m[3], raw: m[0] };
  if (m[4]) return { y: m[6] ? +m[6] : null, m: +m[5], d: +m[4], raw: m[0] };
  return { y: m[9] ? +m[9] : null, m: monthOf(m[8]), d: +m[7], raw: m[0] };
}

function ymd(y: number, m: number, d: number): string | null {
  if (y < 1970 || y > 2100 || m < 1 || m > 12 || d < 1) return null;
  if (d > new Date(y, m, 0).getDate()) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function resolve(a: Tok, b: Tok | null, refYear: number, chunk: string): Period | string {
  // A date without a year takes it from the other end, else from `refYear`.
  const ya = a.y ?? b?.y ?? refYear;
  const yb = b ? (b.y ?? ya) : ya;
  const from = ymd(ya, a.m, a.d);
  if (!from) return `Datumet "${a.raw.trim()}" finns inte.`;
  const to = b ? ymd(yb, b.m, b.d) : from;
  if (!to) return `Datumet "${b?.raw.trim()}" finns inte.`;
  if (to < from) {
    return `"${chunk}" slutar före den börjar. Skriv året om perioden går över årsskiftet.`;
  }
  if (rangeDays(from, to, MAX_PERIOD_DAYS + 1).length > MAX_PERIOD_DAYS) {
    return `En period får vara högst ${MAX_PERIOD_DAYS} dagar.`;
  }
  return { from, to };
}

function parseChunk(chunk: string, refYear: number): Period | string {
  const unknown = `Förstår inte "${chunk}". Skriv t.ex. 4/11–6/11 eller 4 nov.`;
  const short = SHORT_RANGE_RE.exec(chunk);
  if (short) {
    const y = short[4] ? +short[4] : null;
    const m = monthOf(short[3]);
    return resolve(
      { y, m, d: +short[1], raw: `${short[1]} ${short[3]}` },
      { y, m, d: +short[2], raw: `${short[2]} ${short[3]}` },
      refYear,
      chunk,
    );
  }
  const found = [...chunk.matchAll(TOKEN_RE)];
  if (found.length === 0 || found.length > 2) return unknown;
  let skeleton = "";
  let at = 0;
  for (const f of found) {
    skeleton += chunk.slice(at, f.index) + "#";
    at = (f.index ?? 0) + f[0].length;
  }
  skeleton += chunk.slice(at);
  if (!SKELETON_RE.test(skeleton)) return unknown;
  return resolve(toTok(found[0]), found[1] ? toTok(found[1]) : null, refYear, chunk);
}

/**
 * Read "4/11–6/11, 10 nov" into periods. Periods are separated by comma, semicolon, "och" or a
 * new line; a period is one date or two dates joined by a dash or "till". Dates may be written
 * 2026-11-04, 4/11, 4.11, 4/11/2026, 4 nov or 4 november 2026, and "4–6 nov" works too. A date
 * without a year uses the other end's year, else `refYear`; a period over New Year therefore needs
 * the year on its first date ("28/12/2026–2/1/2027"). Empty text is an empty selection; anything
 * unreadable, or a period that ends before it starts, comes back as `error`, never guessed.
 */
export function parsePeriods(
  text: string,
  refYear: number,
): { periods: Period[]; error: string | null } {
  const periods: Period[] = [];
  for (const chunk of text.split(/[;,&\n]+|\boch\b/i)) {
    const t = chunk.trim();
    if (!t) continue;
    const r = parseChunk(t, refYear);
    if (typeof r === "string") return { periods: [], error: r };
    periods.push(r);
  }
  return { periods, error: null };
}
