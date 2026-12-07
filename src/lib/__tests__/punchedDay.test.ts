import { describe, expect, it } from "vitest";
import { punchedDay } from "../punchedDay";
import type { Session } from "../types";

const at = (h: number, m = 0) => new Date(2026, 2, 18, h, m).getTime();
const s = (inH: number, inM: number, outH: number | null, outM = 0, extra = {}): Session => ({
  id: `${inH}${inM}`,
  checkIn: at(inH, inM),
  checkOut: outH === null ? null : at(outH, outM),
  manual: false,
  ...extra,
});

describe("punchedDay", () => {
  it("is null without sessions", () => {
    expect(punchedDay([])).toBeNull();
  });

  it("uses the punched start and end for one session (no break set)", () => {
    expect(punchedDay([s(7, 40, 17, 25)])).toEqual({ start: "07:40", end: "17:25" });
  });

  it("takes the time stamped out between sessions as the break", () => {
    expect(punchedDay([s(8, 0, 12, 0), s(12, 45, 17, 0)])).toEqual({
      start: "08:00",
      end: "17:00",
      breakMin: 45,
    });
  });

  it("prefers a registered break", () => {
    expect(punchedDay([s(8, 0, 17, 0, { breakMinutes: 30 })])).toEqual({
      start: "08:00",
      end: "17:00",
      breakMin: 30,
    });
  });

  it("only gives the start while a session is open", () => {
    expect(punchedDay([s(7, 40, null)])).toEqual({ start: "07:40" });
  });

  it("only gives the start for a day that runs past midnight", () => {
    const night: Session = {
      id: "n",
      checkIn: at(22, 0),
      checkOut: at(24, 0) + 3600_000,
      manual: false,
    };
    expect(punchedDay([night])).toEqual({ start: "22:00" });
  });
});
