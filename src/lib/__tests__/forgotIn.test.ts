import { describe, expect, it } from "vitest";
import { sessionFromScheduleStart } from "../forgotIn";

const at = (h: number, m = 0) => new Date(2026, 11, 1, h, m).getTime();

describe("sessionFromScheduleStart", () => {
  it("runs from the scheduled start to now", () => {
    const s = sessionFromScheduleStart("2026-12-01", "08:00", at(16, 30), "x");
    expect(s).toEqual({ id: "x", checkIn: at(8), checkOut: at(16, 30), manual: true });
  });
  it("makes nothing before the start or within 5 minutes of it", () => {
    expect(sessionFromScheduleStart("2026-12-01", "08:00", at(7, 50), "x")).toBeNull();
    expect(sessionFromScheduleStart("2026-12-01", "08:00", at(8, 4), "x")).toBeNull();
    expect(sessionFromScheduleStart("2026-12-01", "08:00", at(8, 5), "x")).not.toBeNull();
  });
  it("rejects junk input", () => {
    expect(sessionFromScheduleStart("nope", "08:00", at(12), "x")).toBeNull();
    expect(sessionFromScheduleStart("2026-12-01", "8", at(12), "x")).toBeNull();
  });
});
