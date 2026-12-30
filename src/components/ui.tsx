// Small presentational pieces shared by the views and sheets. Nothing here knows about
// app state — it only renders what it is given.
import { useState, type ReactNode } from "react";
import { SOURCE_META } from "../lib/actions";
import { fmtMin } from "../lib/schedule";
import { fmtDur, fmtTime } from "../lib/format";
import type { Session } from "../lib/types";
import {
  IconAdjustments as TablerAdjustments,
  IconCalendar as TablerCalendar,
  IconChevronRight as TablerChevronRight,
  IconClock as TablerClock,
  IconCopyCheck as TablerCopyCheck,
  IconFileText as TablerFileText,
  IconLayoutGrid as TablerLayoutGrid,
  IconTrash as TablerTrash,
} from "@tabler/icons-react";
import { Ico } from "./icons";

// ─── Icons ────────────────────────────────────────────────────
// Thin wrappers over Tabler Icons (see icons.tsx) under the names the views already use.
type IconProps = { className?: string };

export function IconEdit({ className = "w-4 h-4" }: IconProps) {
  return <Ico name="pencil" className={className} />;
}
export function IconTrash({ className = "w-4 h-4" }: IconProps) {
  return <TablerTrash className={className} stroke={1.75} aria-hidden />;
}
export function IconLock({ className = "w-4 h-4" }: IconProps) {
  return <Ico name="lock" className={className} />;
}
/** "Select several" (Kalender's Välj button). */
export function IconSelect({ className = "w-4 h-4" }: IconProps) {
  return <TablerCopyCheck className={className} stroke={1.75} aria-hidden />;
}
export function IconCheck({ className = "w-4 h-4" }: IconProps) {
  return <Ico name="check" className={className} stroke={2.25} />;
}
export function IconChevron({ className = "w-4 h-4" }: IconProps) {
  return <TablerChevronRight className={className} stroke={1.75} aria-hidden />;
}
export function IconCalendarX({ className = "w-5 h-5" }: IconProps) {
  return <Ico name="calendarX" className={className} />;
}
export function IconSliders({ className = "w-5 h-5" }: IconProps) {
  return <TablerAdjustments className={className} stroke={1.75} aria-hidden />;
}

const NAV_ICONS = {
  today: TablerClock,
  calendar: TablerCalendar,
  report: TablerFileText,
  more: TablerLayoutGrid,
};

export function NavIcon({ name }: { name: keyof typeof NAV_ICONS }) {
  const C = NAV_ICONS[name];
  return <C className="w-6 h-6" stroke={1.75} aria-hidden />;
}

// ─── Layout bits ──────────────────────────────────────────────
export function Label({ children }: { children: ReactNode }) {
  return <div className="text-[12px] font-semibold text-pc-muted mb-2">{children}</div>;
}

/** White rounded card used throughout the views. */
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`bg-pc-surface rounded-[16px] p-5 mb-3 border border-pc-line ${className}`}>
      {children}
    </section>
  );
}

/**
 * Bottom sheet (the app's modal pattern). Renders nothing while closed, so state inside
 * `children` is fresh on every open.
 */
export function Sheet({
  open = true,
  onClose,
  title,
  subtitle,
  children,
  z = 50,
}: {
  open?: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: ReactNode;
  z?: number;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 flex items-end md:items-center justify-center md:p-6 pc-overlay"
      style={{ background: "var(--pc-overlay)", zIndex: z }}
      onClick={onClose}
    >
      <div
        className="pc-sheet bg-pc-surface w-full max-w-[480px] md:max-w-[560px] rounded-t-[16px] md:rounded-[16px] px-5 pt-6 overflow-y-auto"
        style={{
          paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 28px)",
          maxHeight: "92dvh",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-pc-line rounded-full mx-auto md:hidden mb-5" />
        {title && <div className="font-extrabold text-[22px] tracking-tight mb-1">{title}</div>}
        {subtitle && <div className="text-[13px] text-pc-muted mb-5">{subtitle}</div>}
        {children}
      </div>
    </div>
  );
}

/** A row in the "Mer" list. Other PRs mount their own `<MoreRow>` into the More slots. */
export function MoreRow({
  icon,
  title,
  subtitle,
  onClick,
  trailing,
}: {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  onClick: () => void;
  trailing?: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="pc-press w-full flex items-center gap-3 px-4 py-3.5 text-left border-t border-pc-line first:border-t-0"
    >
      <span className="w-9 h-9 shrink-0 rounded-xl bg-pc-apricot flex items-center justify-center text-[17px] text-pc-orange-deep">
        {icon}
      </span>
      <span className="flex-1 min-w-0">
        <span className="block font-bold text-[14px] text-pc-ink leading-tight">{title}</span>
        {subtitle && (
          <span className="block text-[12px] text-pc-muted font-medium mt-0.5 truncate">
            {subtitle}
          </span>
        )}
      </span>
      {trailing}
      <span className="text-pc-muted shrink-0">
        <IconChevron />
      </span>
    </button>
  );
}

export function PrimaryButton({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="pc-press w-full py-4 rounded-[14px] bg-pc-orange text-white font-bold text-[15px] disabled:opacity-50"
    >
      {children}
    </button>
  );
}

export function SecondaryButton({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="pc-press w-full py-3.5 rounded-[16px] bg-pc-bg border border-pc-line font-bold text-[14px] text-pc-ink disabled:opacity-50"
    >
      {children}
    </button>
  );
}

// ─── Stats ────────────────────────────────────────────────────
export function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[12px] font-semibold text-pc-muted mb-1">{label}</div>
      <div
        className={`text-[22px] font-extrabold tabular-nums tracking-tight ${accent ? "text-pc-orange-deep" : "text-pc-ink"}`}
      >
        {value}
      </div>
    </div>
  );
}

export function FlexSubStat({ label, minutes }: { label: string; minutes: number }) {
  const color = minutes > 0 ? "text-green-600" : minutes < 0 ? "text-red-500" : "text-pc-muted";
  const sign = minutes >= 0 ? "+" : "−";
  return (
    <div className="min-w-0">
      <div className="text-[12px] font-semibold text-pc-muted mb-1 truncate">{label}</div>
      <div
        className={`text-[14px] font-extrabold tabular-nums tracking-tight whitespace-nowrap ${color}`}
      >
        {sign}
        {fmtMin(Math.abs(minutes))}
      </div>
    </div>
  );
}

// ─── Session row ──────────────────────────────────────────────
export function SessionRow({
  session,
  index,
  onEdit,
  onDelete,
  readOnly,
}: {
  session: Session;
  index: number;
  onEdit: () => void;
  onDelete: () => void;
  /** The day is locked: show the pass, hide edit/delete. */
  readOnly?: boolean;
}) {
  const dur = fmtDur(((session.checkOut ?? Date.now()) - session.checkIn) / 60000);
  const timeRange = session.checkOut
    ? `${fmtTime(session.checkIn)} → ${fmtTime(session.checkOut)}`
    : `${fmtTime(session.checkIn)} → pågår`;

  return (
    <div className="flex items-center gap-2 py-1.5">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-[14px] font-bold text-pc-ink">Pass {index + 1}</span>
          {session.manual && (
            <span className="text-[12px] text-pc-muted" title="Manuellt inlagt">
              <Ico name="pencil" />
            </span>
          )}
          {session.source && (
            <span className="text-[11px] text-pc-muted" title={SOURCE_META[session.source].label}>
              <Ico name={SOURCE_META[session.source].icon} />
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          <span className="text-[13px] text-pc-muted tabular-nums font-medium">{timeRange}</span>
          {session.checkOut && (
            <span className="text-[12px] text-pc-orange-deep font-semibold tabular-nums">
              {dur}
            </span>
          )}
        </div>
        {session.note && (
          <div className="text-[11px] text-pc-muted font-medium mt-0.5 leading-snug">
            {session.note}
          </div>
        )}
      </div>
      {!readOnly && (
        <div className="flex items-center gap-1 shrink-0">
          {session.checkOut && (
            <button
              onClick={onEdit}
              className="w-8 h-8 flex items-center justify-center rounded-xl text-pc-muted hover:text-pc-orange hover:bg-pc-peach transition-colors"
              aria-label="Redigera pass"
            >
              <IconEdit />
            </button>
          )}
          <button
            onClick={onDelete}
            className="w-8 h-8 flex items-center justify-center rounded-xl text-pc-muted hover:text-red-500 hover:bg-red-50 transition-colors"
            aria-label="Ta bort pass"
          >
            <IconTrash />
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Month picker ─────────────────────────────────────────────
// Two quick choices (this/last month, labelled with the month names) plus
// "Annan…" which reveals a native <select> with the last 24 months.
export function MonthPicker({
  value,
  onChange,
}: {
  value: { year: number; month: number };
  onChange: (m: { year: number; month: number }) => void;
}) {
  const nowD = new Date();
  const cur = { year: nowD.getFullYear(), month: nowD.getMonth() };
  const prevD = new Date(cur.year, cur.month - 1, 1);
  const prev = { year: prevD.getFullYear(), month: prevD.getMonth() };
  const isCur = value.year === cur.year && value.month === cur.month;
  const isPrev = value.year === prev.year && value.month === prev.month;
  const [showOther, setShowOther] = useState(!isCur && !isPrev);

  const monthLabel = (y: number, m: number, opts: Intl.DateTimeFormatOptions) => {
    const raw = new Date(y, m).toLocaleDateString("sv-SE", opts);
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  };

  const pill = (active: boolean) =>
    `pc-press px-2 py-2.5 rounded-[14px] text-[13px] font-bold border transition-colors ${
      active
        ? "bg-pc-orange text-white border-pc-orange"
        : "bg-pc-surface border-pc-line text-pc-ink"
    }`;

  return (
    <div>
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          className={pill(!showOther && isCur)}
          onClick={() => {
            setShowOther(false);
            onChange(cur);
          }}
        >
          {monthLabel(cur.year, cur.month, { month: "long" })}
        </button>
        <button
          type="button"
          className={pill(!showOther && isPrev)}
          onClick={() => {
            setShowOther(false);
            onChange(prev);
          }}
        >
          {monthLabel(prev.year, prev.month, { month: "long" })}
        </button>
        <button type="button" className={pill(showOther)} onClick={() => setShowOther(true)}>
          {showOther && !isCur && !isPrev
            ? monthLabel(value.year, value.month, { month: "short", year: "2-digit" })
            : "Annan…"}
        </button>
      </div>
      {showOther && (
        <select
          value={`${value.year}-${value.month}`}
          onChange={(e) => {
            const [y, m] = e.target.value.split("-").map(Number);
            onChange({ year: y, month: m });
          }}
          className="pc-input"
          style={{ marginBottom: 0, marginTop: 12 }}
        >
          {Array.from({ length: 24 }, (_, i) => {
            const d = new Date(cur.year, cur.month - i, 1);
            return (
              <option key={i} value={`${d.getFullYear()}-${d.getMonth()}`}>
                {monthLabel(d.getFullYear(), d.getMonth(), { month: "long", year: "numeric" })}
              </option>
            );
          })}
        </select>
      )}
    </div>
  );
}
