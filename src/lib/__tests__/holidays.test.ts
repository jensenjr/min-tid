import { describe, expect, it } from "vitest";
import { easterSunday, holidayOn, holidaysOf, isRedDay } from "../holidays";
import { evaluateDay } from "../days";
import { DEFAULT_SCHEDULE, getEffectiveDayConfig } from "../schedule";

describe("easterSunday", () => {
  it.each([
    [2024, "2024-03-31"],
    [2025, "2025-04-20"],
    [2026, "2026-04-05"],
    [2027, "2027-03-28"],
    [2038, "2038-04-25"],
  ])("%i → %s", (year, date) => {
    expect(easterSunday(year)).toBe(date);
  });
});

describe("Swedish holidays 2026", () => {
  const red = [...holidaysOf(2026)].filter(([, h]) => h.red).map(([d, h]) => `${d} ${h.name}`);

  it("lists the thirteen public holidays", () => {
    expect(red).toEqual([
      "2026-01-01 Nyårsdagen",
      "2026-01-06 Trettondedag jul",
      "2026-04-03 Långfredagen",
      "2026-04-05 Påskdagen",
      "2026-04-06 Annandag påsk",
      "2026-05-01 Första maj",
      "2026-05-14 Kristi himmelsfärdsdag",
      "2026-05-24 Pingstdagen",
      "2026-06-06 Sveriges nationaldag",
      "2026-06-20 Midsommardagen",
      "2026-10-31 Alla helgons dag",
      "2026-12-25 Juldagen",
      "2026-12-26 Annandag jul",
    ]);
  });

  it("names the eves without making them red", () => {
    expect(holidayOn("2026-06-19")).toEqual({ name: "Midsommarafton", red: false });
    expect(holidayOn("2026-12-24")).toEqual({ name: "Julafton", red: false });
    expect(isRedDay("2026-12-24")).toBe(false);
  });

  it("puts Midsommardagen and Alla helgons dag on the right Saturday", () => {
    expect(holidayOn("2027-06-26")?.name).toBe("Midsommardagen"); // Jun 20 2027 is a Sunday
    expect(holidayOn("2025-11-01")?.name).toBe("Alla helgons dag");
    expect(holidayOn("2027-11-06")?.name).toBe("Alla helgons dag");
  });
});

describe("isRedDay", () => {
  it("is true on Sundays and public holidays only", () => {
    expect(isRedDay("2026-12-06")).toBe(true); // Sunday
    expect(isRedDay("2026-12-25")).toBe(true); // Friday, Juldagen
    expect(isRedDay("2026-12-07")).toBe(false); // Monday
    expect(isRedDay("2026-12-05")).toBe(false); // Saturday
    expect(isRedDay("2026-05-01")).toBe(true);
  });
});

describe("free holidays from 2027", () => {
  const cfg = (date: string) => getEffectiveDayConfig(date, DEFAULT_SCHEDULE);

  it.each(["2027-01-01", "2027-01-06", "2027-03-26", "2027-06-25", "2027-12-24", "2027-12-31"])(
    "%s is a day off on an ordinary schedule",
    (date) => {
      expect(cfg(date).active).toBe(false);
      expect(isRedDay(date)).toBe(true);
    },
  );

  it("leaves 2026 and ordinary days as scheduled", () => {
    expect(cfg("2026-12-24").active).toBe(true);
    expect(cfg("2026-12-31").active).toBe(true);
    expect(cfg("2027-01-04").active).toBe(true);
  });

  it("stays a day off under a shortened-day exception", () => {
    const exceptions = { "2027-12-31": { type: "override" as const, endTime: "13:00" } };
    expect(getEffectiveDayConfig("2027-12-31", DEFAULT_SCHEDULE, exceptions).active).toBe(false);
  });

  it("asks no time of the day, and counts work on it as plus", () => {
    const ctx = {
      sessions: [],
      absences: [],
      schedule: DEFAULT_SCHEDULE,
      exceptions: {},
      reportingMode: "schedule" as const,
      trackingStartDate: "2027-01-01",
      today: "2027-12-28",
    };
    const off = evaluateDay("2027-12-24", ctx);
    expect([off.status, off.normMin, off.flexDelta]).toEqual(["off", 0, 0]);
    expect(off.explanation).toContain("Julafton – ledig dag");
    const worked = evaluateDay("2027-12-24", {
      ...ctx,
      dayAdjustments: { "2027-12-24": { date: "2027-12-24", start: "09:00", end: "11:00" } },
    });
    expect(worked.flexDelta).toBe(120);
  });
});
