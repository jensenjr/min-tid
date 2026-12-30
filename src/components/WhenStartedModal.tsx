import { useState } from "react";
import TimeField from "./TimeField";
import { Sheet } from "./ui";
import { hmLocal } from "../lib/dates";
import { MIN_SESSION_MS, timeOnDate } from "../lib/forgotIn";

/**
 * Shown by "Stämpla ut" when nobody checked in: "När började du?". Preset: the
 * schedule's start (when the day has one); "Annan tid" opens the clock. `onChoose`
 * gets the start as a timestamp today; the shell makes the session start → now.
 */
export default function WhenStartedModal({
  date,
  scheduledStart,
  nowMs,
  onCancel,
  onChoose,
}: {
  date: string;
  /** HH:MM of today's scheduled start, or null on a day off. */
  scheduledStart: string | null;
  nowMs: number;
  onCancel: () => void;
  onChoose: (startMs: number) => void;
}) {
  const [other, setOther] = useState(scheduledStart === null);
  const [value, setValue] = useState(scheduledStart ?? "08:00");

  const picked = timeOnDate(date, value);
  const tooLate = picked !== null && nowMs - picked < MIN_SESSION_MS;
  const valid = picked !== null && !tooLate;
  const scheduledMs = scheduledStart ? timeOnDate(date, scheduledStart) : null;
  const scheduleOk = scheduledMs !== null && nowMs - scheduledMs >= MIN_SESSION_MS;

  return (
    <Sheet
      onClose={onCancel}
      title="När började du?"
      subtitle={`Du har inte stämplat in idag. Klockan är ${hmLocal(nowMs)}. Välj när du började, så stämplas du ut nu.`}
    >
      {!other ? (
        <>
          <button
            onClick={() => scheduledMs !== null && onChoose(scheduledMs)}
            disabled={!scheduleOk}
            className="pc-press w-full mb-3 py-4 rounded-[16px] bg-pc-orange text-white font-bold text-[15px] disabled:opacity-50"
          >
            Schemats start (kl. {scheduledStart})
          </button>
          <button
            onClick={() => setOther(true)}
            className="pc-press w-full mb-3 py-4 rounded-[16px] bg-pc-surface border border-pc-line font-bold text-[15px] text-pc-ink"
          >
            Annan tid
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
          {tooLate && (
            <div className="text-red-500 text-[13px] mt-3 font-semibold">
              Starttiden måste vara minst 5 minuter före nu.
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 mt-4">
            <button
              onClick={() => (scheduledStart ? setOther(false) : onCancel())}
              className="pc-press py-4 rounded-[16px] bg-pc-bg border border-pc-line font-bold text-[15px] text-pc-ink"
            >
              {scheduledStart ? "Tillbaka" : "Avbryt"}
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
              Stämpla ut
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
