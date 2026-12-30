// Mer → "Resmål och återkommande utgifter": skapa, se och ta bort sparade genvägar.
// De används sedan i Restid (Justera dag) och i "Lägg till utlägg", där man bara väljer
// datum. Inget schema: en genväg händer aldrig av sig själv.
import { useState } from "react";
import { EXPENSE_META, type ExpenseCategory } from "./ExpenseModal";
import TimeField from "./TimeField";
import { Ico } from "./icons";
import { Label, MoreRow, Sheet } from "./ui";
import {
  expensePresetLine,
  tripPresetLine,
  upsertPreset,
  type ExpensePreset,
  type TripPreset,
} from "../lib/presets";
import { isTravelTime } from "../lib/travel";

const CATEGORIES = (Object.keys(EXPENSE_META) as ExpenseCategory[]).filter(
  (c) => c !== "resetimmar",
);

function num(s: string): number | undefined {
  const v = parseFloat(s.replace(",", "."));
  return Number.isFinite(v) && v > 0 ? v : undefined;
}

function Row({ title, line, onRemove }: { title: string; line: string; onRemove: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-[14px] border border-pc-line bg-pc-bg px-3 py-2.5 mb-2">
      <div className="flex-1 min-w-0">
        <div className="text-[14px] font-bold text-pc-ink truncate">{title}</div>
        {line && <div className="text-[12px] text-pc-muted truncate">{line}</div>}
      </div>
      <button
        type="button"
        onClick={onRemove}
        className="text-[13px] font-bold text-red-600 px-2 py-1"
        aria-label={`Ta bort ${title}`}
      >
        Ta bort
      </button>
    </div>
  );
}

function FormButtons({
  onCancel,
  onSave,
  saveLabel,
}: {
  onCancel: () => void;
  onSave: () => void;
  saveLabel: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 mt-3">
      <button
        type="button"
        onClick={onCancel}
        className="rounded-[14px] border border-pc-line bg-pc-bg py-3 font-bold text-[14px] text-pc-ink"
      >
        Avbryt
      </button>
      <button
        type="button"
        onClick={onSave}
        className="rounded-[14px] bg-pc-orange py-3 font-bold text-[14px] text-white"
      >
        {saveLabel}
      </button>
    </div>
  );
}

function TripForm({ onSave, onCancel }: { onSave: (p: TripPreset) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [km, setKm] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");

  function save() {
    if (!name.trim()) return setErr("Ge resmålet ett namn.");
    if (!isTravelTime(from) || !isTravelTime(to)) return setErr("Ange både från- och tilltid.");
    if (from === to) return setErr("Från- och tilltid kan inte vara samma.");
    if (km.trim() && num(km) === undefined) return setErr("Ange antal km som ett tal.");
    onSave({
      id: crypto.randomUUID(),
      name: name.trim(),
      from,
      to,
      km: num(km),
      note: note.trim() || undefined,
    });
  }

  return (
    <div className="rounded-[14px] border border-pc-line p-3 mb-2">
      <Label>Namn</Label>
      <input
        className="pc-input"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="t.ex. Göteborg, kundbesök"
      />
      <div className="grid grid-cols-2 gap-2 mt-3">
        <div>
          <Label>Från</Label>
          <TimeField label="Resmål från" value={from} onChange={setFrom} />
        </div>
        <div>
          <Label>Till</Label>
          <TimeField label="Resmål till" value={to} onChange={setTo} />
        </div>
      </div>
      <div className="mt-3">
        <Label>Km (valfri, ger milersättning)</Label>
        <input
          className="pc-input"
          type="number"
          inputMode="decimal"
          min={0}
          value={km}
          onChange={(e) => setKm(e.target.value)}
        />
      </div>
      <div className="mt-3">
        <Label>Anteckning (valfri, t.ex. bilen)</Label>
        <input className="pc-input" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {err && <div className="text-red-600 text-[13px] mt-2 font-semibold">{err}</div>}
      <FormButtons onCancel={onCancel} onSave={save} saveLabel="Spara resmål" />
    </div>
  );
}

function ExpenseForm({
  onSave,
  onCancel,
}: {
  onSave: (p: ExpensePreset) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("milersattning");
  const [amount, setAmount] = useState("");
  const [km, setKm] = useState("");
  const [hasReceipt, setHasReceipt] = useState(false);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const mileage = category === "milersattning";

  function save() {
    if (!name.trim()) return setErr("Ge utgiften ett namn.");
    const parsedKm = num(km);
    const parsedAmount = num(amount);
    if (mileage && parsedKm === undefined) return setErr("Ange antal km.");
    if (!mileage && parsedAmount === undefined) return setErr("Ange ett belopp.");
    onSave({
      id: crypto.randomUUID(),
      name: name.trim(),
      category,
      amount: parsedAmount,
      km: mileage ? parsedKm : undefined,
      hasReceipt,
      note: note.trim() || undefined,
    });
  }

  return (
    <div className="rounded-[14px] border border-pc-line p-3 mb-2">
      <Label>Namn</Label>
      <input
        className="pc-input"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="t.ex. Parkering på kontoret"
      />
      <div className="mt-3">
        <Label>Typ</Label>
        <select
          className="pc-input"
          value={category}
          onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {EXPENSE_META[c].label}
            </option>
          ))}
        </select>
      </div>
      {mileage ? (
        <div className="mt-3">
          <Label>Antal km</Label>
          <input
            className="pc-input"
            type="number"
            inputMode="decimal"
            min={0}
            value={km}
            onChange={(e) => setKm(e.target.value)}
          />
        </div>
      ) : (
        <div className="mt-3">
          <Label>Belopp (kr)</Label>
          <input
            className="pc-input"
            type="number"
            inputMode="decimal"
            min={0}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
      )}
      <label className="flex items-center gap-2 mt-3 text-[14px] font-semibold text-pc-ink">
        <input
          type="checkbox"
          checked={hasReceipt}
          onChange={(e) => setHasReceipt(e.target.checked)}
        />
        Kvitto finns
      </label>
      <div className="mt-3">
        <Label>Anteckning (valfri)</Label>
        <input className="pc-input" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {err && <div className="text-red-600 text-[13px] mt-2 font-semibold">{err}</div>}
      <FormButtons onCancel={onCancel} onSave={save} saveLabel="Spara utgift" />
    </div>
  );
}

export function PresetsRow({
  trips,
  expenses,
  onTrips,
  onExpenses,
}: {
  trips: TripPreset[];
  expenses: ExpensePreset[];
  onTrips: (next: TripPreset[]) => void;
  onExpenses: (next: ExpensePreset[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState<"trip" | "expense" | null>(null);
  const count = trips.length + expenses.length;

  function close() {
    setOpen(false);
    setAdding(null);
  }

  return (
    <>
      <MoreRow
        icon={<Ico name="flag" />}
        title="Resmål och återkommande utgifter"
        subtitle={
          count === 0
            ? "Spara det du lägger in ofta, så räcker det med datum"
            : `${trips.length} resmål · ${expenses.length} utgifter`
        }
        onClick={() => setOpen(true)}
      />
      <Sheet
        open={open}
        onClose={close}
        title="Resmål och återkommande utgifter"
        subtitle="Genvägar för det du gör ofta. Du väljer datum varje gång, inget läggs in av sig självt."
      >
        <Label>Resmål</Label>
        {trips.length === 0 && adding !== "trip" && (
          <div className="text-[13px] text-pc-muted mb-3">Inga sparade resmål ännu.</div>
        )}
        {trips.map((p) => (
          <Row
            key={p.id}
            title={p.name}
            line={tripPresetLine(p)}
            onRemove={() => onTrips(trips.filter((t) => t.id !== p.id))}
          />
        ))}
        {adding === "trip" ? (
          <TripForm
            onCancel={() => setAdding(null)}
            onSave={(p) => {
              onTrips(upsertPreset(trips, p));
              setAdding(null);
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => setAdding("trip")}
            className="w-full rounded-[14px] border border-pc-line bg-pc-bg py-3 font-bold text-[14px] text-pc-ink mb-5"
          >
            + Skapa resmål
          </button>
        )}

        <Label>Återkommande utgifter</Label>
        {expenses.length === 0 && adding !== "expense" && (
          <div className="text-[13px] text-pc-muted mb-3">Inga sparade utgifter ännu.</div>
        )}
        {expenses.map((p) => (
          <Row
            key={p.id}
            title={p.name}
            line={`${EXPENSE_META[p.category].label}${
              expensePresetLine(p) ? ` · ${expensePresetLine(p)}` : ""
            }`}
            onRemove={() => onExpenses(expenses.filter((t) => t.id !== p.id))}
          />
        ))}
        {adding === "expense" ? (
          <ExpenseForm
            onCancel={() => setAdding(null)}
            onSave={(p) => {
              onExpenses(upsertPreset(expenses, p));
              setAdding(null);
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => setAdding("expense")}
            className="w-full rounded-[14px] border border-pc-line bg-pc-bg py-3 font-bold text-[14px] text-pc-ink"
          >
            + Skapa återkommande utgift
          </button>
        )}

        <button
          type="button"
          onClick={close}
          className="pc-press w-full mt-5 py-3.5 rounded-[16px] bg-pc-bg border border-pc-line font-bold text-[14px] text-pc-ink"
        >
          Klar
        </button>
      </Sheet>
    </>
  );
}
