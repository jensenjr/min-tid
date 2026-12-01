import { describe, expect, it } from "vitest";
import { easterSunday, holidayOn, holidaysOf, isRedDay } from "../holidays";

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
