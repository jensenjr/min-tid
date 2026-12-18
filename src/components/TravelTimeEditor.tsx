// Restid for one day: list, add, edit and delete trips. Standalone (controlled): the
// caller owns the full `travel` array and gets the next array through onChange.
// Mounted in AdjustDaySheet's `travelSlot` once the navigation PR (PR 5) has landed.
import { useState } from "react";
import type { DayConfig } from "../lib/schedule";
import { fmtDuration } from "../lib/days";
import TimeField from "./TimeField";
import type { ExpenseEntry } from "./ExpenseModal";
import { applyTripPreset, tripPresetLine, type TripPreset } from "../lib/presets";
import {
  isDurationOnly,
  isTravelTime,
  splitTravel,
  travelDurationMin,
  type TravelEntry,
  type TravelRules,
} from "../lib/travel";

type Draft = {
  id: string | null; // null = new
  from: string;
  to: string;
  durationH: string; // duration-only (imported) entries
  durationM: string;
  destination: string;
  note: string;
  imported: boolean;
  km: string; // valfri körsträcka: ger en milersättning (bara för nya resor)
  saveAsPreset: boolean; // "Spara som resmål" (kräver destination som namn)
};

const EMPTY: Draft = {
  id: null,
  from: "",
  to: "",
  durationH: "",
  durationM: "",
  destination: "",
  note: "",
  imported: false,
  km: "",
  saveAsPreset: false,
};

const LABEL = "text-[11px] font-bold uppercase tracking-[0.1em] text-pc-muted mb-2";

function draftOf(e: TravelEntry): Draft {
  const d = e.durationMin ?? 0;
  return {
    id: e.id,
    from: e.from ?? "",
    to: e.to ?? "",
    durationH: d ? String(Math.floor(d / 60)) : "",
    durationM: d ? String(d % 60) : "",
    destination: e.destination ?? "",
    note: e.note ?? "",
    imported: isDurationOnly(e),
    km: "",
    saveAsPreset: false,
  };
}

function splitLine(e: TravelEntry, cfg: DayConfig, rules: TravelRules): string {
  const s = splitTravel(e, cfg, rules);
  const parts: string[] = [];
  if (s.inScheduleMin > 0) parts.push(`${fmtDuration(s.inScheduleMin)} under arbetstid`);
  if (s.outsideMin > 0) {
    const where =
      rules.outside === "payroll"
        ? "till lön"
        : rules.outside === "flex"
          ? "till flex"
          : "räknas inte";
    const credited = rules.outside === "payroll" ? s.payrollMin : s.flexMin;
    parts.push(
      rules.outside === "none"
        ? `${fmtDuration(s.outsideMin)} utanför arbetstid (${where})`
        : `${fmtDuration(s.outsideMin)} utanför arbetstid (${fmtDuration(credited)} ${where})`,
    );
  }
  return parts.join(" · ") || "0 min";
}

export default function TravelTimeEditor({
  date,
  travel,
  dayConfig,
  rules,
  onChange,
  presets = [],
  onSavePreset,
  onAddExpense,
  onRemoveExpense,
}: {
  date: string;
  travel: TravelEntry[];
  /** Effective schedule of `date` (getEffectiveDayConfig). */
  dayConfig: DayConfig;
  rules: TravelRules;
  onChange: (next: TravelEntry[]) => void;
  /** Sparade resmål: ett tryck lägger till resan på dagen (och milersättningen om resmålet har km). */
  presets?: TripPreset[];
  onSavePreset?: (preset: TripPreset) => void;
  /** Needed for km: the mileage expense that a trip with km creates. */
  onAddExpense?: (expense: ExpenseEntry) => void;
  /** Removes the mileage expense that a deleted trip created (linkedExpenseId). */
  onRemoveExpense?: (id: string) => void;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [err, setErr] = useState("");
  const todays = travel.filter((t) => t.date === date);

  function save() {
    if (!draft) return;
    let times: Pick<TravelEntry, "from" | "to" | "durationMin">;
    if (draft.imported) {
      const mins =
        (parseInt(draft.durationH || "0", 10) || 0) * 60 +
        (parseInt(draft.durationM || "0", 10) || 0);
      if (mins <= 0) return setErr("Ange hur lång restiden var.");
      times = { durationMin: mins };
    } else {
      if (!isTravelTime(draft.from) || !isTravelTime(draft.to)) {
        return setErr("Ange både från- och tilltid.");
      }
      if (draft.from === draft.to) return setErr("Från- och tilltid kan inte vara samma.");
      times = { from: draft.from, to: draft.to };
    }
    const prev = draft.id ? travel.find((t) => t.id === draft.id) : undefined;
    const km = parseFloat(draft.km.replace(",", "."));
    const withKm = !prev && !draft.imported && Number.isFinite(km) && km > 0 && !!onAddExpense;
    if (draft.saveAsPreset && !draft.destination.trim()) {
      return setErr("Skriv en destination, den blir resmålets namn.");
    }
    let linkedExpenseId: string | undefined = prev?.linkedExpenseId;
    if (withKm) {
      linkedExpenseId = crypto.randomUUID();
      onAddExpense?.({
        id: linkedExpenseId,
        category: "milersattning",
        date,
        km,
        hasReceipt: false,
        note:
          [draft.destination.trim(), draft.note.trim()].filter(Boolean).join(" · ") || undefined,
        manual: true,
      });
    }
    if (draft.saveAsPreset && !draft.imported && onSavePreset) {
      onSavePreset({
        id: crypto.randomUUID(),
        name: draft.destination.trim(),
        from: draft.from,
        to: draft.to,
        km: withKm ? km : undefined,
        note: draft.note.trim() || undefined,
      });
    }
    const entry: TravelEntry = {
      ...(prev ?? {}),
      id: prev?.id ?? crypto.randomUUID(),
      date,
      from: undefined,
      to: undefined,
      durationMin: undefined,
      ...times,
      destination: draft.destination.trim() || undefined,
      note: draft.note.trim() || undefined,
      imported: draft.imported ? true : undefined,
      linkedExpenseId,
    };
    onChange(prev ? travel.map((t) => (t.id === prev.id ? entry : t)) : [...travel, entry]);
    setDraft(null);
    setErr("");
  }

  function applyPreset(p: TripPreset) {
    const { travel: entry, expense } = applyTripPreset(p, date);
    if (expense && onAddExpense) onAddExpense(expense);
    else delete entry.linkedExpenseId;
    onChange([...travel, entry]);
  }

  function remove(id: string) {
    const gone = travel.find((t) => t.id === id);
    if (gone?.linkedExpenseId) onRemoveExpense?.(gone.linkedExpenseId);
    onChange(travel.filter((t) => t.id !== id));
    if (draft?.id === id) setDraft(null);
  }

  return (
    <div data-testid="travel-time-editor">
      <div className={LABEL}>Restid</div>

      {presets.length > 0 && !draft && (
        <div className="mb-3" data-testid="trip-presets">
          <div className="text-[12px] text-pc-muted mb-1.5">
            Mina resmål, tryck för att lägga till:
          </div>
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p)}
                className="rounded-full border border-pc-line bg-pc-bg px-3 py-2 text-left text-[13px] font-bold text-pc-ink"
              >
                {p.name}
                <span className="ml-1 font-medium text-pc-muted">{tripPresetLine(p)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {todays.length === 0 && !draft && (
        <div className="text-[13px] text-pc-muted mb-3">Ingen restid registrerad.</div>
      )}

      {todays.map((e) => (
        <div
          key={e.id}
          className="flex items-start gap-3 rounded-[14px] border border-pc-line bg-pc-bg px-3 py-2.5 mb-2"
        >
          <div className="flex-1 min-w-0">
            <div className="text-[14px] font-bold text-pc-ink">
              {isDurationOnly(e) ? fmtDuration(travelDurationMin(e)) : `${e.from}–${e.to}`}
              {e.destination ? ` · ${e.destination}` : ""}
              {e.imported && (
                <span className="ml-2 align-middle rounded-full bg-pc-peach px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-pc-bark">
                  importerad
                </span>
              )}
            </div>
            <div className="text-[12px] text-pc-muted">{splitLine(e, dayConfig, rules)}</div>
            {e.note && <div className="text-[12px] text-pc-muted truncate">{e.note}</div>}
          </div>
          <button
            type="button"
            onClick={() => {
              setDraft(draftOf(e));
              setErr("");
            }}
            className="text-[13px] font-bold text-pc-orange px-2 py-1"
            aria-label="Ändra restid"
          >
            Ändra
          </button>
          <button
            type="button"
            onClick={() => remove(e.id)}
            className="text-[13px] font-bold text-red-600 px-2 py-1"
            aria-label="Ta bort restid"
          >
            Ta bort
          </button>
        </div>
      ))}

      {draft ? (
        <div className="rounded-[14px] border border-pc-line p-3 mb-2">
          {draft.imported ? (
            <>
              <div className={LABEL}>Restid (importerad, saknar klockslag)</div>
              <div className="grid grid-cols-2 gap-2 mb-3">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  placeholder="timmar"
                  value={draft.durationH}
                  onChange={(e) => setDraft({ ...draft, durationH: e.target.value })}
                  className="pc-input"
                  aria-label="Timmar"
                />
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={59}
                  step={5}
                  placeholder="minuter"
                  value={draft.durationM}
                  onChange={(e) => setDraft({ ...draft, durationM: e.target.value })}
                  className="pc-input"
                  aria-label="Minuter"
                />
              </div>
              <div className="text-[12px] text-pc-muted mb-3">
                Utan klockslag går det inte att se om resan låg inom arbetstid, så den räknas som
                utanför arbetstid. Fyll i från/till för att få en exakt uppdelning.
              </div>
              <button
                type="button"
                onClick={() => setDraft({ ...draft, imported: false })}
                className="text-[13px] font-bold text-pc-orange mb-3"
              >
                Ange klockslag istället
              </button>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-2 mb-3">
              <div>
                <div className={LABEL}>Från</div>
                <TimeField
                  label="Restid från"
                  value={draft.from}
                  onChange={(v) => setDraft({ ...draft, from: v })}
                />
              </div>
              <div>
                <div className={LABEL}>Till</div>
                <TimeField
                  label="Restid till"
                  value={draft.to}
                  onChange={(v) => setDraft({ ...draft, to: v })}
                />
              </div>
            </div>
          )}
          <div className={LABEL}>
            Destination <span className="normal-case font-medium tracking-normal">(valfri)</span>
          </div>
          <input
            type="text"
            value={draft.destination}
            onChange={(e) => setDraft({ ...draft, destination: e.target.value })}
            className="pc-input"
            placeholder="t.ex. Göteborg"
          />
          <div className={LABEL}>
            Anteckning <span className="normal-case font-medium tracking-normal">(valfri)</span>
          </div>
          <input
            type="text"
            value={draft.note}
            onChange={(e) => setDraft({ ...draft, note: e.target.value })}
            className="pc-input"
          />
          {!draft.id && !draft.imported && (
            <>
              {onAddExpense && (
                <>
                  <div className={LABEL}>
                    Km{" "}
                    <span className="normal-case font-medium tracking-normal">
                      (valfri, ger milersättning)
                    </span>
                  </div>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    value={draft.km}
                    onChange={(e) => setDraft({ ...draft, km: e.target.value })}
                    className="pc-input"
                    aria-label="Km"
                  />
                </>
              )}
              {onSavePreset && (
                <label className="flex items-center gap-2 mb-3 text-[14px] font-semibold text-pc-ink">
                  <input
                    type="checkbox"
                    checked={draft.saveAsPreset}
                    onChange={(e) => setDraft({ ...draft, saveAsPreset: e.target.checked })}
                  />
                  Spara som resmål
                </label>
              )}
            </>
          )}
          {err && <div className="text-red-600 text-[13px] mb-2 font-semibold">{err}</div>}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setErr("");
              }}
              className="rounded-[14px] border border-pc-line bg-pc-bg py-3 font-bold text-[14px] text-pc-ink"
            >
              Avbryt
            </button>
            <button
              type="button"
              onClick={save}
              className="rounded-[14px] bg-pc-orange py-3 font-bold text-[14px] text-white"
            >
              Spara restid
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setDraft({ ...EMPTY });
            setErr("");
          }}
          className="w-full rounded-[14px] border border-pc-line bg-pc-bg py-3 font-bold text-[14px] text-pc-ink"
        >
          + Lägg till restid
        </button>
      )}
    </div>
  );
}
