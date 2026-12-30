import { describe, expect, it } from "vitest";
import {
  MAX_PERIOD_DAYS,
  daysToPeriods,
  formatPeriods,
  parsePeriods,
  periodsToDays,
  rangeDays,
} from "../period";

describe("rangeDays", () => {
  it("is inclusive and works in either order", () => {
    expect(rangeDays("2026-11-04", "2026-11-06")).toEqual([
      "2026-11-04",
      "2026-11-05",
      "2026-11-06",
    ]);
    expect(rangeDays("2026-11-06", "2026-11-04")).toEqual([
      "2026-11-04",
      "2026-11-05",
      "2026-11-06",
    ]);
    expect(rangeDays("2026-11-04", "2026-11-04")).toEqual(["2026-11-04"]);
  });

  it("crosses month, year and the autumn DST change without skipping or repeating a day", () => {
    expect(rangeDays("2026-12-30", "2027-01-02")).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
    // Sweden left summer time on 2026-10-25.
    expect(rangeDays("2026-10-24", "2026-10-26")).toEqual([
      "2026-10-24",
      "2026-10-25",
      "2026-10-26",
    ]);
  });

  it("stops at the cap", () => {
    expect(rangeDays("2026-01-01", "2030-01-01")).toHaveLength(MAX_PERIOD_DAYS);
    expect(rangeDays("2026-01-01", "2030-01-01", 5)).toHaveLength(5);
  });
});

describe("daysToPeriods / formatPeriods", () => {
  it("groups consecutive days and keeps gaps apart", () => {
    expect(
      daysToPeriods(["2026-11-10", "2026-11-05", "2026-11-04", "2026-11-06", "2026-11-04"]),
    ).toEqual([
      { from: "2026-11-04", to: "2026-11-06" },
      { from: "2026-11-10", to: "2026-11-10" },
    ]);
    expect(daysToPeriods([])).toEqual([]);
  });

  it("joins across a month and year boundary", () => {
    expect(daysToPeriods(["2026-12-31", "2027-01-01"])).toEqual([
      { from: "2026-12-31", to: "2027-01-01" },
    ]);
  });

  it("writes day and month, and the year only when it differs from the reference year", () => {
    const periods = daysToPeriods(["2026-11-04", "2026-11-05", "2026-11-06", "2026-11-10"]);
    expect(formatPeriods(periods, 2026)).toBe("4 nov – 6 nov, 10 nov");
    expect(formatPeriods(periods, 2027)).toBe("4 nov 2026 – 6 nov 2026, 10 nov 2026");
    expect(formatPeriods([], 2026)).toBe("");
  });

  it("writes the year on both ends of a period over New Year", () => {
    const periods = daysToPeriods(["2026-12-30", "2026-12-31", "2027-01-01"]);
    expect(formatPeriods(periods, 2026)).toBe("30 dec 2026 – 1 jan 2027");
    expect(formatPeriods(periods, 2027)).toBe("30 dec 2026 – 1 jan 2027");
  });
});

describe("parsePeriods", () => {
  const ok = (text: string, refYear = 2026) => {
    const r = parsePeriods(text, refYear);
    expect(r.error).toBeNull();
    return r.periods;
  };
  const bad = (text: string, refYear = 2026) => {
    const r = parsePeriods(text, refYear);
    expect(r.error).not.toBeNull();
    expect(r.periods).toEqual([]);
    return r.error as string;
  };

  it("reads the same text it writes", () => {
    const periods = daysToPeriods(["2026-11-04", "2026-11-05", "2026-11-06", "2026-11-10"]);
    expect(ok(formatPeriods(periods, 2026))).toEqual(periods);
    const other = daysToPeriods(["2026-12-30", "2026-12-31", "2027-01-01"]);
    expect(ok(formatPeriods(other, 2026))).toEqual(other);
  });

  it("accepts the usual Swedish ways of writing a day", () => {
    const one = [{ from: "2026-11-04", to: "2026-11-04" }];
    expect(ok("2026-11-04")).toEqual(one);
    expect(ok("4/11")).toEqual(one);
    expect(ok("4.11")).toEqual(one);
    expect(ok("04/11/2026")).toEqual(one);
    expect(ok("4 nov")).toEqual(one);
    expect(ok("4 november")).toEqual(one);
    expect(ok("4 NOV. 2026")).toEqual(one);
    expect(ok(" 4 nov ")).toEqual(one);
  });

  it("reads a period with a dash, 'till' or a shared month", () => {
    const week = [{ from: "2026-11-04", to: "2026-11-06" }];
    expect(ok("4/11-6/11")).toEqual(week);
    expect(ok("4/11 – 6/11")).toEqual(week);
    expect(ok("4 nov — 6 nov")).toEqual(week);
    expect(ok("4 nov till 6 nov")).toEqual(week);
    expect(ok("2026-11-04 - 2026-11-06")).toEqual(week);
    expect(ok("2026-11-04–2026-11-06")).toEqual(week);
    expect(ok("4–6 nov")).toEqual(week);
    expect(ok("4-6 november 2026")).toEqual(week);
  });

  it("reads several periods", () => {
    const expected = [
      { from: "2026-11-04", to: "2026-11-06" },
      { from: "2026-11-10", to: "2026-11-10" },
    ];
    expect(ok("4/11–6/11, 10/11")).toEqual(expected);
    expect(ok("4/11–6/11; 10 nov")).toEqual(expected);
    expect(ok("4 nov – 6 nov och 10 nov")).toEqual(expected);
    expect(ok("4/11–6/11\n10/11")).toEqual(expected);
  });

  it("takes a missing year from the other end, else from the reference year", () => {
    expect(ok("4/11", 2027)).toEqual([{ from: "2027-11-04", to: "2027-11-04" }]);
    expect(ok("4/11–6/11/2027", 2020)).toEqual([{ from: "2027-11-04", to: "2027-11-06" }]);
    expect(ok("4 nov 2027 – 6 nov", 2020)).toEqual([{ from: "2027-11-04", to: "2027-11-06" }]);
    // Over New Year the first date carries its year.
    expect(ok("28/12/2026–2/1/2027", 2020)).toEqual([{ from: "2026-12-28", to: "2027-01-02" }]);
    expect(ok("30 dec 2026 – 2 jan 2027", 2020)).toEqual([
      { from: "2026-12-30", to: "2027-01-02" },
    ]);
  });

  it("treats empty text as nothing selected", () => {
    expect(ok("")).toEqual([]);
    expect(ok("  ,  ; ")).toEqual([]);
  });

  it("refuses what it cannot read instead of guessing", () => {
    expect(bad("hej")).toContain("Förstår inte");
    expect(bad("4/11 –")).toContain("Förstår inte");
    expect(bad("4 nov 6 nov")).toContain("Förstår inte");
    expect(bad("4/11, 5/11 6/11")).toContain("Förstår inte");
    expect(bad("4/11/26")).toContain("Förstår inte");
    expect(bad("1/2/3/4")).toContain("Förstår inte");
    expect(bad("4/11 – 6/11 – 8/11")).toContain("Förstår inte");
  });

  it("refuses days that do not exist", () => {
    expect(bad("31/2")).toContain("finns inte");
    expect(bad("30/2/2026")).toContain("finns inte");
    expect(bad("0/11")).toContain("finns inte");
    expect(bad("4/13")).toContain("finns inte");
    expect(bad("2026-02-29")).toContain("finns inte");
    expect(parsePeriods("29/2/2028", 2026).error).toBeNull();
  });

  it("refuses a period that ends before it starts, never wraps a year silently", () => {
    expect(bad("6/11–4/11")).toContain("slutar före");
    expect(bad("28/12–2/1")).toContain("slutar före");
    expect(bad("28/12–2/1/2027")).toContain("slutar före");
    expect(bad("2027-01-02 – 2026-12-28")).toContain("slutar före");
  });

  it("refuses a period that is far too long", () => {
    expect(bad("1/1/2026–1/1/2030")).toContain("högst");
    expect(parsePeriods("1/1/2026–31/12/2026", 2026).error).toBeNull();
  });
});

describe("periodsToDays", () => {
  it("lists the days once, sorted, and leaves out locked days", () => {
    const periods = [
      { from: "2026-11-04", to: "2026-11-06" },
      { from: "2026-11-05", to: "2026-11-07" },
    ];
    expect(periodsToDays(periods, () => false)).toEqual({
      days: ["2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07"],
      locked: 0,
    });
    const r = periodsToDays(periods, (d) => d.startsWith("2026-11-0") && d >= "2026-11-06");
    expect(r.days).toEqual(["2026-11-04", "2026-11-05"]);
    expect(r.locked).toBe(2);
  });
});
