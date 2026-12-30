// Swedish public holidays ("röda dagar"). From FREE_HOLIDAYS_FROM the public holidays and
// the eves in FREE_EVES are days off whatever the week schedule says (getEffectiveDayConfig):
// no norm, no flex minus, no vacation day, and work on them is all plus. Earlier dates keep
// the old rule (display only, absence "Helgdag"), so history never changes.
import { addDaysStr } from "./schedule";

export type Holiday = {
  name: string;
  /** A public holiday (helgdag by law, red in the almanac). The eves are named but not red. */
  red: boolean;
};

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** Easter Sunday (Gregorian, anonymous algorithm) as a local day key. */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return ymd(year, month, day);
}

/** The Saturday in [from, from + 6] (Midsommardagen, Alla helgons dag). */
function saturdayFrom(year: number, month: number, day: number): string {
  const start = ymd(year, month, day);
  const dow = new Date(year, month - 1, day, 12).getDay(); // 0 = Sunday
  return addDaysStr(start, (6 - dow + 7) % 7);
}

const cache = new Map<number, Map<string, Holiday>>();

/** Every named day of a year: the public holidays (red) and the big eves (not red). */
export function holidaysOf(year: number): Map<string, Holiday> {
  const hit = cache.get(year);
  if (hit) return hit;
  const easter = easterSunday(year);
  const midsommar = saturdayFrom(year, 6, 20);
  const list: [string, string, boolean][] = [
    [ymd(year, 1, 1), "Nyårsdagen", true],
    [ymd(year, 1, 6), "Trettondedag jul", true],
    [addDaysStr(easter, -2), "Långfredagen", true],
    [addDaysStr(easter, -1), "Påskafton", false],
    [easter, "Påskdagen", true],
    [addDaysStr(easter, 1), "Annandag påsk", true],
    [ymd(year, 5, 1), "Första maj", true],
    [addDaysStr(easter, 39), "Kristi himmelsfärdsdag", true],
    [addDaysStr(easter, 49), "Pingstdagen", true],
    [ymd(year, 6, 6), "Sveriges nationaldag", true],
    [addDaysStr(midsommar, -1), "Midsommarafton", false],
    [midsommar, "Midsommardagen", true],
    [saturdayFrom(year, 10, 31), "Alla helgons dag", true],
    [ymd(year, 12, 24), "Julafton", false],
    [ymd(year, 12, 25), "Juldagen", true],
    [ymd(year, 12, 26), "Annandag jul", true],
    [ymd(year, 12, 31), "Nyårsafton", false],
  ];
  const map = new Map(list.map(([date, name, red]) => [date, { name, red }]));
  cache.set(year, map);
  return map;
}

/** The named day on a date ("Juldagen", "Midsommarafton"), or null. */
export function holidayOn(date: string): Holiday | null {
  return holidaysOf(Number(date.slice(0, 4))).get(date) ?? null;
}

export const FREE_HOLIDAYS_FROM = "2027-01-01";
const FREE_EVES = new Set(["Midsommarafton", "Julafton", "Nyårsafton"]);

/** The name of the holiday that makes this date a day off, or null. */
export function freeHolidayOn(date: string): string | null {
  if (date < FREE_HOLIDAYS_FROM) return null;
  const h = holidayOn(date);
  return h && (h.red || FREE_EVES.has(h.name)) ? h.name : null;
}

/** Red in the calendar: every Sunday, every public holiday and every free eve. */
export function isRedDay(date: string): boolean {
  const [y, m, d] = date.split("-").map(Number);
  if (new Date(y, m - 1, d, 12).getDay() === 0) return true;
  return (holidayOn(date)?.red ?? false) || freeHolidayOn(date) !== null;
}
