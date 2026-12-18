// Sparade genvägar: "Resmål" (en återkommande resa) och "Återkommande utgift". De är mallar,
// inte scheman: man väljer själv datum när de används. Pure, no React.
import type { ExpenseCategory, ExpenseEntry } from "../components/ExpenseModal";
import { isTravelTime } from "./travel";
import type { TravelEntry } from "./types";

/** En sparad resa: namn, från/till (klockslag), ev. km (milersättning) och en anteckning (t.ex. bilen). */
export type TripPreset = {
  id: string;
  name: string;
  from: string;
  to: string;
  km?: number;
  note?: string;
};

/** En sparad utgift: typ, belopp och/eller km, kvitto och anteckning. */
export type ExpensePreset = {
  id: string;
  name: string;
  category: ExpenseCategory;
  amount?: number;
  km?: number;
  hasReceipt: boolean;
  note?: string;
};

const CATEGORIES: ExpenseCategory[] = [
  "milersattning",
  "traktamente",
  "resetimmar",
  "parkering",
  "kost",
  "representation",
  "ovrigt",
];

function positive(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined;
}

function text(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

export function parseTripPresets(raw: unknown): TripPreset[] {
  if (!Array.isArray(raw)) return [];
  const out: TripPreset[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const e = r as Record<string, unknown>;
    const name = text(e.name);
    if (typeof e.id !== "string" || !e.id || !name) continue;
    if (!isTravelTime(e.from) || !isTravelTime(e.to) || e.from === e.to) continue;
    const p: TripPreset = { id: e.id, name, from: e.from, to: e.to };
    const km = positive(e.km);
    if (km !== undefined) p.km = km;
    const note = text(e.note);
    if (note) p.note = note;
    out.push(p);
  }
  return out;
}

export function parseExpensePresets(raw: unknown): ExpensePreset[] {
  if (!Array.isArray(raw)) return [];
  const out: ExpensePreset[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const e = r as Record<string, unknown>;
    const name = text(e.name);
    if (typeof e.id !== "string" || !e.id || !name) continue;
    if (!CATEGORIES.includes(e.category as ExpenseCategory)) continue;
    const category = e.category as ExpenseCategory;
    const amount = positive(e.amount);
    const km = positive(e.km);
    // Milersättning needs km, everything else needs an amount: otherwise it cannot be saved.
    if (category === "milersattning" ? km === undefined : amount === undefined) continue;
    const p: ExpensePreset = { id: e.id, name, category, hasReceipt: e.hasReceipt === true };
    if (amount !== undefined) p.amount = amount;
    if (km !== undefined && category === "milersattning") p.km = km;
    const note = text(e.note);
    if (note) p.note = note;
    out.push(p);
  }
  return out;
}

/** Dirty-device sync merge: union by id, local wins. */
export function mergePresets<T extends { id: string }>(server: T[], local: T[]): T[] {
  const byId = new Map<string, T>();
  for (const p of server) byId.set(p.id, p);
  for (const p of local) byId.set(p.id, p);
  return [...byId.values()];
}

/** Lägg till eller ersätt (samma id) en mall. */
export function upsertPreset<T extends { id: string }>(list: T[], preset: T): T[] {
  return list.some((p) => p.id === preset.id)
    ? list.map((p) => (p.id === preset.id ? preset : p))
    : [...list, preset];
}

/**
 * Använd ett resmål på ett datum: restiden, och om resmålet har km även en
 * milersättning som restiden pekar på (`linkedExpenseId`).
 */
export function applyTripPreset(
  preset: TripPreset,
  date: string,
  newId: () => string = () => crypto.randomUUID(),
): { travel: TravelEntry; expense?: ExpenseEntry } {
  const travel: TravelEntry = {
    id: newId(),
    date,
    from: preset.from,
    to: preset.to,
    destination: preset.name,
  };
  if (preset.note) travel.note = preset.note;
  if (preset.km === undefined) return { travel };
  const expense: ExpenseEntry = {
    id: newId(),
    category: "milersattning",
    date,
    km: preset.km,
    hasReceipt: false,
    note: preset.note ? `${preset.name} · ${preset.note}` : preset.name,
    manual: true,
  };
  travel.linkedExpenseId = expense.id;
  return { travel, expense };
}

/** Använd en återkommande utgift på ett datum. */
export function applyExpensePreset(
  preset: ExpensePreset,
  date: string,
  newId: () => string = () => crypto.randomUUID(),
): ExpenseEntry {
  return {
    id: newId(),
    category: preset.category,
    date,
    amount: preset.amount,
    km: preset.km,
    hasReceipt: preset.hasReceipt,
    note: preset.note ?? preset.name,
    manual: true,
  };
}

/** En rad som beskriver mallen i en knapp eller lista. */
export function tripPresetLine(p: TripPreset): string {
  return `${p.from}–${p.to}${p.km ? ` · ${p.km} km` : ""}`;
}

export function expensePresetLine(p: ExpensePreset): string {
  const parts: string[] = [];
  if (p.km) parts.push(`${p.km} km`);
  if (p.amount) parts.push(`${p.amount} kr`);
  return parts.join(" · ");
}
