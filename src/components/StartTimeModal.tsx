import { useState } from "react";
import TimeField from "./TimeField";
import { Sheet } from "./ui";
import { hmLocal } from "../lib/dates";
import type { StartCheck } from "../lib/startFlex";
import { parseHm } from "../lib/timeField";

/** "HH:MM" on the local day of `nowMs` as a timestamp; null if it isn't a time. */
function timeOnDay(value: string, nowMs: number): number | null {
  const t = parseHm(value);
  if (!t) return null;
  const d = new Date(nowMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), t.h, t.m).getTime();
}

/**
 * Shown when the first check-in of the day is outside the "Flexibel starttid" window:
 * "Ditt schema börjar 08:00 – stämmer det att du checkar in nu, eller vill du sätta
 * starttid?" `onChoose(undefined)` punches in now; a timestamp starts the session then.
 */
export default function StartTimeModal({
  check,
  nowMs,
  onCancel,
  onChoose,
}: {
  check: StartCheck;
  nowMs: number;
  onCancel: () => void;
  onChoose: (startMs: number | undefined) => void;
}) {
  const late = check.kind === "late";
  // Late: the likely intent is the scheduled start. Early: now (a start can't be in the future).
  const [value, setValue] = useState(late ? check.scheduledStart : hmLocal(nowMs));
  const [showPicker, setShowPicker] = useState(false);

  // Always on the day of the check-in, so only "not in the future" is left to check.
  const picked = timeOnDay(value, nowMs);
  const inFuture = picked !== null && picked > nowMs;
  const valid = picked !== null && !inFuture;

  return (
    <Sheet
      onClose={onCancel}
      title={late ? "Du checkar in sent" : "Du checkar in tidigt"}
      subtitle={`Ditt schema börjar ${check.scheduledStart} och klockan är ${hmLocal(nowMs)}. Stämmer det, eller vill du sätta starttid?`}
    >
      {!showPicker ? (
        <>
          <button
            onClick={() => onChoose(undefined)}
            className="pc-press w-full mb-3 py-4 rounded-[16px] bg-pc-orange text-white font-bold text-[15px]"
          >
            Ja, stämpla in nu (kl. {hmLocal(nowMs)})
          </button>
          {late && (
            <button
              onClick={() => onChoose(check.scheduledStartMs)}
              className="pc-press w-full mb-3 py-4 rounded-[16px] bg-pc-surface border border-pc-line font-bold text-[15px] text-pc-ink"
            >
              Stämpla in enligt schema (kl. {check.scheduledStart})
            </button>
          )}
          <button
            onClick={() => setShowPicker(true)}
            className="pc-press w-full mb-3 py-4 rounded-[16px] bg-pc-surface border border-pc-line font-bold text-[15px] text-pc-ink"
          >
            Sätt starttid
          </button>
          <button
            onClick={onCancel}
            className="pc-press w-full py-3 rounded-[16px] bg-transparent font-semibold text-[14px] text-pc-muted"
          >
            Avbryt
          </button>
        </>
      ) : (
        <>
          <div className="text-[12px] font-semibold text-pc-muted mb-2">Starttid</div>
          <TimeField label="Starttid" value={value} onChange={setValue} />
          {inFuture && (
            <div className="text-red-500 text-[13px] mt-3 font-semibold">
              Starttiden kan inte vara i framtiden.
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 mt-4">
            <button
              onClick={() => setShowPicker(false)}
              className="pc-press py-4 rounded-[16px] bg-pc-bg border border-pc-line font-bold text-[15px] text-pc-ink"
            >
              Tillbaka
            </button>
            <button
              onClick={() => valid && picked !== null && onChoose(picked)}
              disabled={!valid}
              className="pc-press py-4 rounded-[16px] font-bold text-[15px]"
              style={{
                background: valid ? "var(--pc-orange)" : "var(--pc-line-2)",
                color: valid ? "white" : "var(--pc-sand)",
              }}
            >
              Stämpla in
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
