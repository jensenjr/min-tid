import { describe, expect, it } from "vitest";
import { sessionUntilNow, timeOnDate } from "../forgotIn";

const at = (h: number, m = 0) => new Date(2026, 11, 1, h, m).getTime();

describe("timeOnDate", () => {
  it("reads HH:MM on a local day", () => {
    expect(timeOnDate("2026-12-01", "08:00")).toBe(at(8));
  });
  it("rejects junk", () => {
    expect(timeOnDate("nope", "08:00")).toBeNull();
    expect(timeOnDate("2026-12-01", "8")).toBeNull();
  });
});

describe("sessionUntilNow", () => {
  it("runs from the start to now", () => {
    expect(sessionUntilNow(at(8), at(16, 30), "x")).toEqual({
      id: "x",
      checkIn: at(8),
      checkOut: at(16, 30),
      manual: true,
    });
  });
  it("makes nothing in the future or within 5 minutes", () => {
    expect(sessionUntilNow(at(9), at(8), "x")).toBeNull();
    expect(sessionUntilNow(at(8), at(8, 4), "x")).toBeNull();
    expect(sessionUntilNow(at(8), at(8, 5), "x")).not.toBeNull();
    expect(sessionUntilNow(NaN, at(8), "x")).toBeNull();
  });
});
