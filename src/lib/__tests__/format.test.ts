import { describe, expect, it } from "vitest";
import { weekLabel, weekOf } from "../format";

describe("weekOf / weekLabel", () => {
  it("uses ISO weeks, Monday first", () => {
    expect(weekOf("2026-11-30")).toBe(49); // Monday
    expect(weekOf("2026-12-06")).toBe(49); // Sunday, same week
    expect(weekOf("2026-12-07")).toBe(50);
    expect(weekOf("2026-12-31")).toBe(53); // 2026 has 53 weeks
    expect(weekOf("2027-01-03")).toBe(53);
    expect(weekOf("2027-01-04")).toBe(1);
  });

  it("is short or long", () => {
    expect(weekLabel("2026-12-01")).toBe("v. 49");
    expect(weekLabel("2026-12-01", true)).toBe("vecka 49");
  });
});
