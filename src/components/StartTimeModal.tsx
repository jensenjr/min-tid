import { useState } from "react";
import TimeField from "./TimeField";
import { Sheet } from "./ui";
import { ymdLocal } from "../lib/dates";
import type { StartCheck } from "../lib/startFlex";

function hm(ms: number): string {
  return new Date(ms).toLocaleTimeString("sv-SE", { hour: "2-digit", minute: "2-digit" });
}

function fromHm(value: string, nowMs: number): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const d = new Date(nowMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), Number(m[1]), Number(m[2])).getTime();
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
  const [value, setValue] = useState(late ? check.scheduledStart : hm(nowMs));
  const [showPicker, setShowPicker] = useState(false);

  const picked = fromHm(value, nowMs);
  const inFuture = picked !== null && picked > nowMs;
  // Only the day of the check-in: the session must not start before the day does.
  const valid =
    picked !== null && !inFuture && ymdLocal(new Date(picked)) === ymdLocal(new Date(nowMs));

  return (
    <Sheet
      onClose={onCancel}
      title={late ? "Du checkar in sent" : "Du checkar in tidigt"}
      subtitle={`Ditt schema börjar ${check.scheduledStart} och klockan är ${hm(nowMs)}. Stämmer det, eller vill du sätta starttid?`}
    >
      {!showPicker ? (
        <>
          <button
            onClick={() => onChoose(undefined)}
            className="pc-press w-full mb-3 py-4 rounded-[16px] bg-pc-orange text-white font-bold text-[15px]"
          >
            Ja, stämpla in nu (kl. {hm(nowMs)})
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
