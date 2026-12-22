import { describe, expect, it } from "vitest";
import { workedFromSessions } from "../days";
import { overlapping } from "../overlap";

const at = (hm: string) => new Date(`2026-12-21T${hm}:00`).getTime();
const s = (id: string, from: string, to: string) => ({
  id,
  checkIn: at(from),
  checkOut: at(to),
  manual: false,
});
const cfg = { active: true, startTime: "08:00", endTime: "17:00", lunchMinutes: 60 };

describe("overlapping sessions", () => {
  it("counts a pass inside another once, and still deducts the lunch", () => {
    const list = [s("a", "08:00", "16:45"), s("b", "15:00", "16:00")];
    const w = workedFromSessions(list, cfg, 300, at("23:00"));
    expect(w.rawMin).toBe(525);
    expect(w.workedMin).toBe(465);
    expect(w.rule).toBe("auto-lunch");
    expect(overlapping(list[0], list, at("23:00"))).toEqual([list[1]]);
  });

  it("does not treat touching passes as overlapping", () => {
    const list = [s("a", "08:00", "12:00"), s("b", "12:00", "17:00")];
    expect(overlapping(list[0], list, at("23:00"))).toEqual([]);
    expect(workedFromSessions(list, cfg, 300, at("23:00")).rule).toBe("punched-out");
  });
});
