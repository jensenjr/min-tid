import { useEffect, useRef, useState, type CSSProperties } from "react";
import { isCompleteTyped, parseTyped } from "../lib/timeField";
import { Ico } from "./icons";

// 24-hour clock popover (the browser's own picker shows AM/PM in some locales and cannot be
// styled): hours 00–23 and minutes in 5-minute steps, tap to set. The typed field above it
// accepts any minute.
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));

function ClockPopover({
  value,
  clearable,
  align,
  onPick,
  onClose,
}: {
  align: "left" | "right";
  value: string;
  clearable: boolean;
  onPick: (v: string) => void;
  onClose: () => void;
}) {
  const ok = /^\d{2}:\d{2}$/.test(value);
  const h = ok ? value.slice(0, 2) : "";
  const m = ok ? value.slice(3) : "";
  const cell = (on: boolean) => ({
    background: on ? "var(--pc-orange)" : "transparent",
    color: on ? "#fff" : "var(--pc-ink)",
  });
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-label="Välj tid (24 timmar)"
        className={`absolute ${align === "left" ? "left-0" : "right-0"} top-full mt-2 z-50 w-[250px] rounded-[18px] bg-pc-surface border border-pc-line p-3`}
        style={{ boxShadow: "0 8px 28px rgb(0 0 0 / 0.25)" }}
      >
        <div className="text-[11px] font-semibold text-pc-muted mb-1.5">Timme</div>
        <div className="grid grid-cols-6 gap-1 mb-3">
          {HOURS.map((x) => (
            <button
              key={x}
              type="button"
              onClick={() => onPick(`${x}:${m || "00"}`)}
              className="py-1.5 rounded-[10px] text-[14px] font-bold tabular-nums"
              style={cell(x === h)}
            >
              {x}
            </button>
          ))}
        </div>
        <div className="text-[11px] font-semibold text-pc-muted mb-1.5">Minut</div>
        <div className="grid grid-cols-6 gap-1 mb-3">
          {MINUTES.map((x) => (
            <button
              key={x}
              type="button"
              onClick={() => onPick(`${h || "08"}:${x}`)}
              className="py-1.5 rounded-[10px] text-[14px] font-bold tabular-nums"
              style={cell(x === m)}
            >
              {x}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          {clearable && (
            <button
              type="button"
              onClick={() => {
                onPick("");
                onClose();
              }}
              className="flex-1 py-2 rounded-[12px] bg-pc-apricot text-pc-ink text-[13px] font-bold"
            >
              Rensa
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2 rounded-[12px] bg-pc-orange text-white text-[13px] font-bold"
          >
            Klar
          </button>
        </div>
      </div>
    </>
  );
}

// Time input used everywhere instead of a bare <input type="time">:
//  • a text field you type into freely ("1645", "16:45", "16.45", "945" → 09:45). Tapping it
//    clears the shown time so you can type straight away; leaving it untouched brings the old
//    time back. Typed times are taken exactly as written.
//  • a clock button that opens our own 24-hour clock (see ClockPopover).

function IconClock() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.2" />
      <path
        d="M12 7v5l3.2 2"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function TimeField({
  value,
  onChange,
  label = "Tid",
  placeholder = "tt:mm",
  clearable = false,
  disabled = false,
  compact = false,
  clearButton = false,
  popoverAlign = "right",
  className = "pc-input",
  style,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Accessible name, e.g. "Slut". */
  label?: string;
  placeholder?: string;
  /** An emptied field means "no time" (e.g. an ongoing session's end). */
  clearable?: boolean;
  disabled?: boolean;
  /** Small variant for the schedule rows. */
  compact?: boolean;
  /** A small × inside the field that empties it and puts the cursor there. */
  clearButton?: boolean;
  /** Which edge of the field the clock opens from. */
  popoverAlign?: "left" | "right";
  className?: string;
  style?: CSSProperties;
}) {
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const typedRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);

  // Follow outside changes (clock picker, other fields) while the user isn't typing.
  useEffect(() => {
    if (!focused) setText(value);
  }, [value, focused]);

  const commitTyped = () => {
    setFocused(false);
    if (!typedRef.current) {
      // Tapped in and out without typing: keep the old time.
      setText(value);
      return;
    }
    const parsed = parseTyped(text);
    if (parsed === null || (parsed === "" && !clearable)) {
      setInvalid(parsed === null);
      setText(value);
      return;
    }
    setInvalid(false);
    setText(parsed);
    if (parsed !== value) onChange(parsed);
  };

  const { marginBottom, ...fieldStyle } = style ?? {};
  const size = compact ? 34 : clearButton ? 40 : 52;
  const showClear = clearButton && !disabled && !focused && !!value;

  return (
    <div
      className={`relative flex items-stretch ${clearButton ? "gap-1.5" : "gap-2"}`}
      style={{ marginBottom: marginBottom ?? (compact ? 0 : 16) }}
    >
      <span className="relative flex flex-1 min-w-0">
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          aria-label={label}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          value={text}
          placeholder={focused && value ? value : placeholder}
          maxLength={5}
          onFocus={() => {
            setFocused(true);
            setInvalid(false);
            typedRef.current = false;
            setText("");
          }}
          onChange={(e) => {
            typedRef.current = true;
            const next = e.target.value.replace(/[^\d:., ]/g, "");
            setText(next);
            // Let the rest of the form follow along as soon as the time is complete.
            if (isCompleteTyped(next)) {
              const parsed = parseTyped(next);
              if (parsed) onChange(parsed);
            }
          }}
          onBlur={commitTyped}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              typedRef.current = false;
              e.currentTarget.blur();
            }
          }}
          className={`${className} tabular-nums`}
          style={{
            marginBottom: 0,
            flex: 1,
            minWidth: 0,
            ...(invalid ? { borderColor: "var(--pc-danger)" } : null),
            ...(showClear ? { paddingRight: 34 } : null),
            ...fieldStyle,
          }}
        />
        {showClear && (
          <button
            type="button"
            aria-label={`Rensa ${label.toLowerCase()}`}
            onClick={() => {
              setInvalid(false);
              onChange("");
              inputRef.current?.focus();
            }}
            className="absolute right-0 inset-y-0 w-9 flex items-center justify-center text-pc-muted"
          >
            <Ico name="x" className="w-4 h-4" />
          </button>
        )}
      </span>
      <span className="shrink-0">
        <button
          type="button"
          disabled={disabled}
          aria-label={`${label} – välj med klockan`}
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="flex items-center justify-center rounded-[14px] bg-pc-apricot text-pc-orange-deep"
          style={{ width: size, height: "100%", minHeight: size, opacity: disabled ? 0.4 : 1 }}
        >
          <IconClock />
        </button>
        {open && (
          <ClockPopover
            value={value}
            clearable={clearable}
            align={popoverAlign}
            onPick={(v) => {
              setInvalid(false);
              onChange(v);
            }}
            onClose={() => setOpen(false)}
          />
        )}
      </span>
    </div>
  );
}
