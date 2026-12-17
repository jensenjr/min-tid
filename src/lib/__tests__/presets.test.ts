import { describe, expect, it } from "vitest";
import {
  applyExpensePreset,
  applyTripPreset,
  mergePresets,
  parseExpensePresets,
  parseTripPresets,
  upsertPreset,
} from "../presets";

let n = 0;
const id = () => `id${++n}`;

describe("trip presets", () => {
  it("keeps valid presets and drops junk", () => {
    const out = parseTripPresets([
      { id: "a", name: " Göteborg ", from: "07:30", to: "08:45", km: 42, note: "Volvo" },
      { id: "b", name: "x", from: "07:30", to: "07:30" },
      { id: "c", name: "", from: "07:30", to: "08:00" },
      { name: "no id", from: "07:30", to: "08:00" },
      null,
    ]);
    expect(out).toEqual([
      { id: "a", name: "Göteborg", from: "07:30", to: "08:45", km: 42, note: "Volvo" },
    ]);
    expect(parseTripPresets("nope")).toEqual([]);
  });

  it("uses a preset on a date: travel plus a linked mileage expense", () => {
    const { travel, expense } = applyTripPreset(
      { id: "a", name: "Göteborg", from: "07:30", to: "08:45", km: 42, note: "Volvo" },
      "2026-12-17",
      id,
    );
    expect(travel).toMatchObject({
      date: "2026-12-17",
      from: "07:30",
      to: "08:45",
      destination: "Göteborg",
      note: "Volvo",
    });
    expect(expense).toMatchObject({
      category: "milersattning",
      date: "2026-12-17",
      km: 42,
      hasReceipt: false,
      manual: true,
    });
    expect(travel.linkedExpenseId).toBe(expense!.id);
  });

  it("adds no expense when the preset has no km", () => {
    const r = applyTripPreset(
      { id: "a", name: "Kontoret", from: "07:00", to: "07:20" },
      "2026-12-17",
      id,
    );
    expect(r.expense).toBeUndefined();
    expect(r.travel.linkedExpenseId).toBeUndefined();
  });
});

describe("expense presets", () => {
  it("requires km for mileage and an amount for everything else", () => {
    const out = parseExpensePresets([
      { id: "a", name: "Till jobbet", category: "milersattning", km: 12 },
      { id: "b", name: "Parkering", category: "parkering", amount: 40, hasReceipt: true },
      { id: "c", name: "Tom", category: "kost" },
      { id: "d", name: "Fel typ", category: "annat", amount: 5 },
    ]);
    expect(out.map((p) => p.id)).toEqual(["a", "b"]);
    expect(out[1].hasReceipt).toBe(true);
  });

  it("uses a preset on a date", () => {
    const e = applyExpensePreset(
      { id: "b", name: "Parkering", category: "parkering", amount: 40, hasReceipt: true },
      "2026-12-20",
      id,
    );
    expect(e).toMatchObject({
      category: "parkering",
      date: "2026-12-20",
      amount: 40,
      hasReceipt: true,
      note: "Parkering",
      manual: true,
    });
  });
});

describe("helpers", () => {
  it("merges by id with local winning, and upserts", () => {
    const merged = mergePresets(
      [
        { id: "a", v: 1 },
        { id: "b", v: 1 },
      ],
      [{ id: "a", v: 2 }],
    );
    expect(merged).toEqual([
      { id: "a", v: 2 },
      { id: "b", v: 1 },
    ]);
    expect(upsertPreset([{ id: "a", v: 1 }], { id: "a", v: 3 })).toEqual([{ id: "a", v: 3 }]);
    expect(upsertPreset([{ id: "a", v: 1 }], { id: "b", v: 3 })).toHaveLength(2);
  });
});
