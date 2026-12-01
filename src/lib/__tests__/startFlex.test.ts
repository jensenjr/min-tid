import { describe, expect, it } from "vitest";
import { startFlexCheck, startFlexLabel, validStartFlex } from "../startFlex";
import { migrateDayStatusState, mergeDayStatusState } from "../confirm";

const cfg = { active: true, startTime: "08:00" };
const at = (hm: string, date = "2026-03-04") => {
  const [h, m] = hm.split(":").map(Number);
  const [y, mo, d] = date.split("-").map(Number);
  return new Date(y, mo - 1, d, h, m).getTime();
};
const check = (hm: string, over: Partial<Parameters<typeof startFlexCheck>[0]> = {}) =>
  startFlexCheck({
    flexMin: 60,
    cfg,
    date: "2026-03-04",
    nowMs: at(hm),
    hasSessionToday: false,
    ...over,
  });

describe("startFlexCheck", () => {
  it("lets a check-in inside the window straight through, edges included", () => {
    expect(check("08:00")).toBeNull();
    expect(check("07:00")).toBeNull();
    expect(check("09:00")).toBeNull();
  });
  it("asks after the window (13:00 on an 08–17 schedule)", () => {
    const c = check("13:00");
    expect(c?.kind).toBe("late");
    expect(c?.scheduledStart).toBe("08:00");
    expect(c?.scheduledStartMs).toBe(at("08:00"));
  });
  it("asks before the window", () => {
    expect(check("06:59")?.kind).toBe("early");
    expect(check("09:01")?.kind).toBe("late");
  });
  it("never asks when off, on a day off, or for a second session", () => {
    expect(check("13:00", { flexMin: 0 })).toBeNull();
    expect(check("13:00", { cfg: { active: false, startTime: "08:00" } })).toBeNull();
    expect(check("13:00", { hasSessionToday: true })).toBeNull();
  });
  it("uses a wider window when set", () => {
    expect(check("09:45", { flexMin: 120 })).toBeNull();
    expect(check("10:01", { flexMin: 120 })?.kind).toBe("late");
  });
});

describe("validStartFlex / label", () => {
  it("accepts whole minutes 0–360 and rejects junk", () => {
    expect(validStartFlex(60)).toBe(60);
    expect(validStartFlex(0)).toBe(0);
    expect(validStartFlex(-5)).toBeUndefined();
    expect(validStartFlex(999)).toBeUndefined();
    expect(validStartFlex("60")).toBeUndefined();
    expect(validStartFlex(NaN)).toBeUndefined();
  });
  it("labels the presets and odd values", () => {
    expect(startFlexLabel(0)).toBe("Fråga aldrig");
    expect(startFlexLabel(60)).toBe("±1 timme");
    expect(startFlexLabel(45)).toBe("±45 min");
    expect(startFlexLabel(180)).toBe("±3 h");
  });
});

describe("persistence", () => {
  it("defaults to off for existing data and keeps a stored value", () => {
    expect(migrateDayStatusState({}).startFlexMin).toBe(0);
    expect(migrateDayStatusState({ startFlexMin: 30 }).startFlexMin).toBe(30);
    expect(migrateDayStatusState({ startFlexMin: "x" }).startFlexMin).toBe(0);
  });
  it("merges as a local scalar, an explicit 0 included", () => {
    expect(mergeDayStatusState({ startFlexMin: 60 }, { startFlexMin: 0 }).startFlexMin).toBe(0);
    expect(mergeDayStatusState({ startFlexMin: 60 }, {}).startFlexMin).toBe(60);
    expect(mergeDayStatusState({}, { startFlexMin: 15 }).startFlexMin).toBe(15);
  });
});
