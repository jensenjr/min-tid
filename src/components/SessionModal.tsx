import { useState } from "react";
import { overlapping } from "../lib/overlap";
import { type ScheduleSource, fmtMin, getEffectiveDayConfig, netDayMin } from "../lib/schedule";
import { hmLocal, todayLocal as todayStr, ymdLocal } from "../lib/dates";
import { fmtDur } from "../lib/format";
import type { Session } from "../lib/types";
import { type DayBlock, fillSessions, planFill } from "../lib/fill";
import { Label } from "./ui";
import TimeField from "./TimeField";
import { Ico } from "./icons";

// ─── Session Modal ─────────────────────────────────────────────
// "Lägg till tid" (single day or "Flera dagar") and "Redigera pass".
export type { DayBlock };

export default function SessionModal({
  session,
  defaultDate,
  schedule,
  existingSessions,
  dayBlock,
  onClose,
  onSave,
  onSaveMany,
}: {
  session?: Session;
  defaultDate?: string;
  schedule: ScheduleSource;
  existingSessions?: Session[];
  /** Why a day cannot take new sessions: locked month, or an adjustment already covers it. */
  dayBlock?: (date: string) => DayBlock;
  onClose: () => void;
  onSave: (s: Session) => void;
  onSaveMany?: (s: Session[]) => void;
}) {
  const isEdit = !!session;
  const initDate = session ? ymdLocal(new Date(session.checkIn)) : (defaultDate ?? todayStr());
  const initCfg = getEffectiveDayConfig(initDate, schedule);

  // Pre-fill times from schedule when adding a new session
  const initStart = session
    ? new Date(session.checkIn).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : initCfg.active
      ? initCfg.startTime
      : "";
  const initEnd = session?.checkOut
    ? new Date(session.checkOut).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : // A running session keeps only its start: the end is what you are about to enter.
      !session && initCfg.active
      ? initCfg.endTime
      : "";

  const [multiDay, setMultiDay] = useState(false);
  const [date, setDate] = useState(initDate);
  const [startTime, setStartTime] = useState(initStart);
  const [endTime, setEndTime] = useState(initEnd);
  // Multi-day range + percentage of each day's scheduled net
  const [fromDate, setFromDate] = useState(initDate);
  const [toDate, setToDate] = useState(initDate);
  const [pct, setPct] = useState(100);
  const [note, setNote] = useState(session?.note ?? "");
  const [err, setErr] = useState("");

  const dayCfg = getEffectiveDayConfig(date, schedule);
  const scheduledMins = netDayMin(dayCfg);

  // A new session follows the chosen day's schedule as long as the times are untouched.
  function changeDate(next: string) {
    const before = getEffectiveDayConfig(date, schedule);
    const after = getEffectiveDayConfig(next, schedule);
    setDate(next);
    if (isEdit || !next) return;
    if (startTime !== (before.active ? before.startTime : "")) return;
    if (endTime !== (before.active ? before.endTime : "")) return;
    setStartTime(after.active ? after.startTime : "");
    setEndTime(after.active ? after.endTime : "");
  }

  const presetPcts = [100, 75, 50, 25] as const;

  // The sessions a multi-day save would create (see lib/fill.ts for the rules).
  function buildMultiDayPlan() {
    return planFill({ from: fromDate, to: toDate, pct, schedule, existingSessions, dayBlock });
  }

  function handleSave() {
    if (!startTime) {
      setErr("Ange starttid.");
      return;
    }
    const block = dayBlock?.(date);
    if (block === "locked") {
      setErr("Månaden är låst. Lås upp den först.");
      return;
    }
    const checkIn = new Date(`${date}T${startTime}`).getTime();
    const checkOut = endTime ? new Date(`${date}T${endTime}`).getTime() : null;
    if (checkOut && checkOut <= checkIn) {
      setErr("Sluttid måste vara efter starttid.");
      return;
    }
    const now = Date.now();
    const draft = { id: session?.id ?? "", checkIn, checkOut, manual: true };
    const clash = overlapping(draft, existingSessions ?? [], now)[0];
    if (clash) {
      const end = clash.checkOut ? hmLocal(clash.checkOut) : "pågående";
      setErr(
        `Tiden överlappar passet ${ymdLocal(new Date(clash.checkIn))} ${hmLocal(clash.checkIn)}–${end}. Ändra eller ta bort det först.`,
      );
      return;
    }
    onSave({
      ...(session ?? {}),
      id: session?.id ?? crypto.randomUUID(),
      checkIn,
      checkOut,
      manual: true,
      note: note.trim() || undefined,
      // The scheduled shift gets the scheduled lunch, so the day comes out at exactly the
      // norm (also a short one that the automatic lunch rule would leave alone).
      ...(!isEdit &&
      dayCfg.active &&
      startTime === dayCfg.startTime &&
      endTime === dayCfg.endTime &&
      !(existingSessions ?? []).some((x) => ymdLocal(new Date(x.checkIn)) === date)
        ? { breakMinutes: dayCfg.lunchMinutes }
        : {}),
    });
  }

  function handleSaveMulti() {
    if (!fromDate || !toDate) {
      setErr("Ange period.");
      return;
    }
    if (toDate < fromDate) {
      setErr("Slutdatum måste vara samma som eller efter startdatum.");
      return;
    }
    const plan = buildMultiDayPlan();
    if (plan.tooLong) {
      setErr("Perioden är för lång (max ca 4 månader).");
      return;
    }
    if (plan.days.length === 0) {
      setErr("Inga schemalagda dagar att fylla i perioden.");
      return;
    }
    const sessions = fillSessions(plan, note);
    (onSaveMany ?? ((list: Session[]) => list.forEach(onSave)))(sessions);
  }

  const previewMs =
    startTime && endTime
      ? new Date(`${date}T${endTime}`).getTime() - new Date(`${date}T${startTime}`).getTime()
      : null;
  const previewMin = previewMs !== null && previewMs > 0 ? previewMs / 60000 : null;

  // Net of the lunch, the way the day will be counted (see evaluateDay).
  const alone = !(existingSessions ?? []).some(
    (x) => x.id !== session?.id && ymdLocal(new Date(x.checkIn)) === date,
  );
  const untouched = dayCfg.active && startTime === dayCfg.startTime && endTime === dayCfg.endTime;
  const lunch =
    previewMin !== null && alone && dayCfg.active && (untouched || previewMin > 300)
      ? dayCfg.lunchMinutes
      : 0;
  const netMin = previewMin === null ? null : previewMin - lunch;

  const plan = multiDay ? buildMultiDayPlan() : null;
  const singleBlock = !multiDay ? dayBlock?.(date) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-6 pc-overlay"
      style={{ background: "var(--pc-overlay)" }}
      onClick={onClose}
    >
      <div
        className="pc-sheet bg-pc-surface w-full max-w-[480px] md:max-w-[560px] rounded-t-[24px] md:rounded-[24px] px-6 pt-4 overflow-y-auto"
        style={{
          paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)",
          maxHeight: "92dvh",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-pc-line rounded-full mx-auto md:hidden mb-3" />
        <div className="font-extrabold text-[20px] tracking-tight">
          {isEdit ? "Redigera pass" : "Ange tid"}
        </div>
        <div className="text-[13px] text-pc-muted mb-3">
          {multiDay
            ? "Fyll flera dagar på en gång med en andel av schemat."
            : dayCfg.active
              ? `Schema: ${dayCfg.startTime}–${dayCfg.endTime} · ${fmtMin(scheduledMins)} netto`
              : "Välj datum, start och sluttid."}
        </div>

        {/* Single day / multi-day toggle (only when adding) */}
        {!isEdit && (
          <div className="flex gap-2 mb-3">
            <button
              type="button"
              onClick={() => {
                setMultiDay(false);
                setErr("");
              }}
              className={`flex-1 py-2 rounded-[14px] text-[13px] font-bold border transition-colors ${
                !multiDay
                  ? "bg-pc-orange text-white border-pc-orange"
                  : "bg-pc-bg border-pc-line text-pc-ink"
              }`}
            >
              En dag
            </button>
            <button
              type="button"
              onClick={() => {
                setMultiDay(true);
                setErr("");
              }}
              className={`flex-1 py-2 rounded-[14px] text-[13px] font-bold border transition-colors ${
                multiDay
                  ? "bg-pc-orange text-white border-pc-orange"
                  : "bg-pc-bg border-pc-line text-pc-ink"
              }`}
            >
              Flera dagar
            </button>
          </div>
        )}

        {!multiDay ? (
          <>
            <Label>Datum</Label>
            <input
              type="date"
              value={date}
              onChange={(e) => changeDate(e.target.value)}
              className="pc-input"
            />
            {singleBlock === "locked" && (
              <div className="text-[12px] text-amber-700 font-semibold -mt-2 mb-3">
                <Ico name="lock" /> Månaden är låst — lås upp den för att lägga till tid.
              </div>
            )}
            {singleBlock === "adjusted" && (
              <div className="text-[12px] text-amber-700 font-semibold -mt-2 mb-3">
                Dagen är justerad. Stämplingar ersätts av justeringen.
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <Label>Start</Label>
                <TimeField
                  label="Starttid"
                  value={startTime}
                  onChange={setStartTime}
                  clearable
                  clearButton
                  popoverAlign="left"
                  style={{ marginBottom: 12 }}
                />
              </div>
              <div className="min-w-0">
                <Label>Stopp</Label>
                <TimeField
                  label="Sluttid"
                  value={endTime}
                  onChange={setEndTime}
                  placeholder="Pågår"
                  clearable
                  clearButton
                  style={{ marginBottom: 12 }}
                />
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="min-w-0">
                <Label>Från</Label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => {
                    setFromDate(e.target.value);
                    if (e.target.value > toDate) setToDate(e.target.value);
                  }}
                  className="pc-input min-w-0"
                />
              </div>
              <div className="min-w-0">
                <Label>Till</Label>
                <input
                  type="date"
                  value={toDate}
                  min={fromDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="pc-input min-w-0"
                />
              </div>
            </div>

            <Label>Andel av schemat per dag</Label>
            <div className="grid grid-cols-4 gap-2 mb-3">
              {presetPcts.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPct(p)}
                  className={`py-2 rounded-[12px] text-[13px] font-bold border transition-colors ${
                    pct === p
                      ? "bg-pc-orange text-white border-pc-orange"
                      : "bg-pc-bg border-pc-line text-pc-ink"
                  }`}
                >
                  {p}%
                </button>
              ))}
            </div>
          </>
        )}

        <Label>
          Anteckning <span className="normal-case font-medium tracking-normal">(valfri)</span>
        </Label>
        <input
          type="text"
          placeholder={multiDay ? "t.ex. VAB 50 %, delad omsorg" : "t.ex. Jobbade ikapp på kvällen"}
          aria-label="Anteckning"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="pc-input"
        />

        {!multiDay && netMin !== null && netMin > 0 && (
          <div className="bg-pc-peach rounded-2xl px-4 py-2 mb-3">
            <div className="font-extrabold text-pc-orange-deep text-[17px]">
              {fmtDur(netMin)}
              {lunch > 0 && ` netto · ${lunch} min lunch`}
            </div>
            {scheduledMins > 0 && (
              <div className="text-[12px] text-pc-muted mt-0.5">
                {netMin >= scheduledMins
                  ? `Uppfyller schema (${fmtMin(scheduledMins)})`
                  : `${fmtMin(scheduledMins - netMin)} kvar till schema`}
              </div>
            )}
          </div>
        )}

        {multiDay && plan && !plan.tooLong && (
          <div className="bg-pc-peach rounded-2xl px-4 py-2 mb-3">
            {plan.days.length > 0 ? (
              <>
                <div className="font-extrabold text-pc-orange-deep text-[17px]">
                  {plan.days.length} {plan.days.length === 1 ? "dag" : "dagar"} ·{" "}
                  {fmtDur(plan.totalNet)} totalt
                </div>
                <div className="text-[12px] text-pc-muted mt-0.5">
                  {pct}% av schemat per dag
                  {plan.skippedInactive > 0 && ` · ${plan.skippedInactive} lediga hoppas över`}
                  {plan.skippedExisting > 0 && ` · ${plan.skippedExisting} redan registrerade`}
                  {plan.skippedBlocked > 0 && ` · ${plan.skippedBlocked} låsta/justerade`}
                </div>
              </>
            ) : (
              <div className="text-[13px] text-pc-muted">
                Inga schemalagda dagar i perioden.
                {plan.skippedExisting > 0 &&
                  ` ${plan.skippedExisting} dag(ar) är redan registrerade.`}
                {plan.skippedBlocked > 0 && ` ${plan.skippedBlocked} dag(ar) är låsta/justerade.`}
              </div>
            )}
          </div>
        )}

        {err && <div className="text-red-600 text-[13px] mb-3">{err}</div>}

        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={onClose}
            className="pc-press py-3 rounded-[16px] bg-pc-bg border border-pc-line font-bold text-[15px] text-pc-ink"
          >
            Avbryt
          </button>
          <button
            onClick={multiDay ? handleSaveMulti : handleSave}
            className="pc-press py-3 rounded-[16px] bg-pc-orange text-white font-bold text-[15px]"
          >
            {isEdit
              ? "Spara ändringar"
              : multiDay
                ? `Spara ${plan?.days.length ?? 0} ${plan?.days.length === 1 ? "dag" : "dagar"}`
                : "Spara"}
          </button>
        </div>
      </div>
    </div>
  );
}
