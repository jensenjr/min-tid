import { describe, expect, it } from "vitest";
import { type DayContext, evaluateDay } from "../days";

const day = (d: string, from: string, to: string) => ({
  id: d + from,
  checkIn: new Date(`${d}T${from}:00`).getTime(),
  checkOut: new Date(`${d}T${to}:00`).getTime(),
  manual: false,
});
const cfg = { active: true, startTime: "08:00", endTime: "17:00", lunchMinutes: 60 };
const off = { ...cfg, active: false };
const week = { mon: cfg, tue: cfg, wed: cfg, thu: cfg, fri: cfg, sat: off, sun: off };
const ctx = (over: Partial<DayContext>): DayContext => ({
  sessions: [],
  absences: [],
  schedule: week,
  exceptions: {},
  reportingMode: "punch",
  trackingStartDate: "2026-12-14",
  today: "2026-12-20",
  now: new Date("2026-12-20T12:00:00").getTime(),
  friskvardMinPerWeek: 60,
  ...over,
});
const flex = (date: string, c: DayContext) => evaluateDay(date, c).flexDelta;

describe("friskvård", () => {
  it("covers missing time, once per week", () => {
    const c = ctx({
      sessions: [day("2026-12-14", "08:00", "16:15"), day("2026-12-15", "08:00", "16:15")],
    });
    expect(flex("2026-12-14", c)).toBe(0); // 45 min short, all covered
    expect(flex("2026-12-15", c)).toBe(-30); // only 15 min of the hour left
  });

  it("never gives plus flex", () => {
    const c = ctx({
      sessions: [day("2026-12-14", "08:00", "17:00")],
      absences: [
        {
          id: "f",
          category: "friskard",
          manual: true,
          startDate: "2026-12-14",
          endDate: "2026-12-14",
          hours: 1,
        },
      ],
    });
    expect(flex("2026-12-14", c)).toBe(0);
    expect(flex("2026-12-14", ctx({ sessions: [day("2026-12-14", "08:00", "17:30")] }))).toBe(30);
  });

  it("changes nothing when it is not set", () => {
    const c = ctx({
      friskvardMinPerWeek: undefined,
      sessions: [day("2026-12-14", "08:00", "16:00")],
    });
    expect(flex("2026-12-14", c)).toBe(-60);
  });
});
