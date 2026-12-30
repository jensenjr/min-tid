import { punchedDay } from "../lib/punchedDay";
import { lazy, Suspense, useState, useEffect, useRef, type ReactNode } from "react";
import { APP_NAME } from "../lib/brand";
import { fmtDuration } from "../lib/days";
import { overlapping } from "../lib/overlap";
import Onboarding, { type OnboardingResult } from "./Onboarding";
import ScheduleEditorModal from "./schedule/ScheduleEditorModal";
import AbsenceModal, { ABSENCE_META, type AbsenceEntry } from "./AbsenceModal";
import ExpenseModal, { type ExpenseEntry } from "./ExpenseModal";
import SettingsModal from "./SettingsModal";
import SyncModal from "./SyncModal";
import FlexBreakdownModal from "./FlexBreakdownModal";
import LatePunchoutModal from "./LatePunchoutModal";
import WhenStartedModal from "./WhenStartedModal";
import StartTimeModal from "./StartTimeModal";
import {
  consumeStartFlexFromUrl,
  readStartFlexMin,
  startFlexCheck,
  type StartCheck,
} from "../lib/startFlex";
import AutomationModal from "./AutomationModal";
import SessionModal, { type DayBlock } from "./SessionModal";
import DayExceptionModal from "./DayExceptionModal";
import ThemeToggle from "./ThemeToggle";
import AdjustDaySheet from "./AdjustDaySheet";
import ConfirmSheet from "./ConfirmSheet";
import { ScheduleBanner } from "./dayUi";
import { MoreRow, NavIcon, Sheet } from "./ui";
import TravelTimeEditor from "./TravelTimeEditor";
import { TravelReportRow, TravelRulesRow } from "./TravelUi";
// Loaded on first open: keeps the Excel import code out of the main bundle.
const ImportModal = lazy(() => import("./ImportModal"));
import Today from "../views/Today";
import Calendar from "../views/Calendar";
import Report from "../views/Report";
import More from "../views/More";
import type { DayActions, MoreSlots, ReportSlots } from "../views/types";
import {
  consumeActionFromUrl,
  isDuplicateAction,
  rememberAction,
  SOURCE_META,
  type ParsedAction,
  type ActionSource,
} from "../lib/actions";
import {
  syncPush,
  syncPull,
  syncDeleteAccount,
  syncForgetDeviceKey,
  SyncApiError,
  SYNC_TOKEN_KEY,
  SYNC_REV_KEY,
  SYNC_DIRTY_KEY,
  SYNC_USERNAME_KEY,
  SYNC_PHONE_KEY,
  type SyncState,
} from "../lib/sync";
import { loadSyncBase, mergeThreeWay, sameValue, saveSyncBase } from "../lib/merge";
import {
  logSyncFailure,
  readSyncErrorLog,
  explainSyncError,
  type SyncFailure,
} from "../lib/syncDiagnostics";
import {
  type WeekSchedule,
  type SchedulePeriod,
  DEFAULT_SCHEDULE,
  addDaysStr,
  netDayMin,
  migrateSchedules,
  mergePeriods,
  parsePeriods,
  periodFromWeek,
  legacyScheduleOf,
  getEffectiveDayConfig,
} from "../lib/schedule";
import { sessionUntilNow } from "../lib/forgotIn";
import { ymdLocal, todayLocal as todayStr, getWeekMonday, isYmd } from "../lib/dates";
import {
  evaluateDay,
  fmtSignedDuration,
  liveDayDelta,
  sessionsOn,
  getAbsencesForDate,
  type DayContext,
  type MinBreakRule,
} from "../lib/days";
import { computeFlex, computeWeeklyFlex } from "../lib/flex";
import { parseVacation, vacationBalance, vacationLine } from "../lib/vacation";
import VacationCard from "./VacationCard";
import {
  confirmDay,
  confirmMonth,
  isDayLocked,
  migrateDayStatusState,
  mergeDayStatusState,
  unconfirmDay,
  unlockMonth,
} from "../lib/confirm";
import { buildAttend, lateThresholdMs } from "../lib/attend";
import { applyBulkStatus } from "../lib/bulk";
import { mergeFlexAdjustments, parseFlexAdjustments } from "../lib/flexAdjust";
import {
  DEFAULT_TRAVEL_RULES,
  makeTravelFor,
  mergeTravelState,
  migrateTravelState,
} from "../lib/travel";
import {
  mergePresets,
  parseExpensePresets,
  parseTripPresets,
  upsertPreset,
  type ExpensePreset,
  type TripPreset,
} from "../lib/presets";
import { PresetsRow } from "./PresetsUi";
import { fmtTime, monthTitle } from "../lib/format";
import { nextTrackingStart, punchLeaveEstimate, scheduledLeaveTime } from "../lib/today";
import type {
  Session,
  ScheduleException,
  ReportingMode,
  AuditEntry,
  DayAdjustment,
  FlexAdjustment,
  LockedMonth,
  VacationSettings,
  TravelEntry,
  TravelRules,
  AppState as StorageShape,
} from "../lib/types";
import type { ImportPatch } from "../lib/excel/plan";
import { useDebugMode } from "../lib/debugMode";
import {
  DEMO_STORAGE_KEY,
  buildDemoState,
  exitDemoUrl,
  isDemoSearch,
  shouldSync,
  storageKeyFor,
} from "../lib/demo";
import { Ico } from "./icons";
import { CALENDAR_UNDER_TODAY_QUERY, useMediaQuery } from "../hooks/useMediaQuery";

// ─── Constants ────────────────────────────────────────────────
const SHORT_SESSION_THRESHOLD_MS = 60 * 1000;

function now() {
  return Date.now();
}

// ─── Storage ──────────────────────────────────────────────────
// In demo mode the state is always rebuilt from the seed: neither the real key nor an old
// demo copy is read, so every ?demo=1 entry starts fresh.
function load(demo: boolean): StorageShape {
  if (demo) return buildDemoState(ymdLocal(new Date())) as StorageShape;
  try {
    const raw = localStorage.getItem(storageKeyFor(false));
    const p = raw ? JSON.parse(raw) : {};
    // Derive trackingStartDate for existing users who don't have it yet:
    // use the earliest session date, so historic flex isn't blown up by missing days.
    let trackingStartDate: string | undefined = p.trackingStartDate;
    if (!trackingStartDate && Array.isArray(p.sessions) && p.sessions.length > 0) {
      const dates = (p.sessions as Session[]).map((s) => ymdLocal(new Date(s.checkIn))).sort();
      trackingStartDate = dates[0];
    }
    // `schedules` is the source of truth. An older state with only `schedule` (or the
    // oldest `normHours`) becomes one period valid from the tracking start date.
    const schedules = migrateSchedules({
      schedules: p.schedules,
      schedule: p.schedule,
      normHours: p.normHours,
      trackingStartDate,
    });
    // Old "Resetimmar" expenses become duration-only travel entries (once; idempotent).
    const travelState = migrateTravelState(p);
    return {
      name: p.name ?? "",
      schedule: legacyScheduleOf(schedules, ymdLocal(new Date())),
      schedules,
      department: p.department,
      onboardingDone: p.onboardingDone ?? false,
      sessions: p.sessions ?? [],
      absences: p.absences ?? [],
      expenses: travelState.expenses,
      travel: travelState.travel,
      travelRules: travelState.travelRules,
      flexBaseMinutes: typeof p.flexBaseMinutes === "number" ? p.flexBaseMinutes : 0,
      flexBaseDate: isYmd(p.flexBaseDate) ? p.flexBaseDate : undefined,
      flexAdjustments: parseFlexAdjustments(p.flexAdjustments),
      vacation: parseVacation(p.vacation),
      tripPresets: parseTripPresets(p.tripPresets),
      expensePresets: parseExpensePresets(p.expensePresets),
      friskvardMinPerWeek:
        typeof p.friskvardMinPerWeek === "number" ? p.friskvardMinPerWeek : undefined,
      trackingStartDate,
      scheduleExceptions:
        p.scheduleExceptions &&
        typeof p.scheduleExceptions === "object" &&
        !Array.isArray(p.scheduleExceptions)
          ? (p.scheduleExceptions as Record<string, ScheduleException>)
          : {},
      // Day status: reportingMode resolved once (stored wins, else "punch" for users with
      // sessions, else "schedule") and persisted by save(); the rest defaults to empty.
      ...migrateDayStatusState(p),
    };
  } catch {
    return {
      name: "",
      schedule: DEFAULT_SCHEDULE,
      schedules: migrateSchedules({}),
      onboardingDone: false,
      sessions: [],
      absences: [],
      expenses: [],
      travel: [],
      travelRules: DEFAULT_TRAVEL_RULES,
      flexBaseMinutes: 0,
      scheduleExceptions: {},
      ...migrateDayStatusState({}),
    };
  }
}

function save(data: StorageShape, demo: boolean) {
  try {
    localStorage.setItem(storageKeyFor(demo), JSON.stringify(data));
  } catch {
    /* ignore */
  }
}

// ─── Sync merge ───────────────────────────────────────────────
// Used only when this device has local edits the server has never seen *and* another
// device wrote in the meantime. Union by id — an entry that exists on either side is
// kept, and the local copy wins for an id present on both (the user just touched it).
// When the device is clean we adopt the server state wholesale instead, so deletions
// made on the other device propagate properly.
function mergeById<T extends { id: string }>(server: T[], local: T[]): T[] {
  const byId = new Map<string, T>();
  for (const e of server) if (e && e.id) byId.set(e.id, e);
  for (const e of local) if (e && e.id) byId.set(e.id, e);
  return [...byId.values()];
}

function mergeSyncState(server: SyncState, local: SyncState): SyncState {
  const trackingStartDate = [server.trackingStartDate, local.trackingStartDate]
    .filter((d): d is string => !!d)
    .sort()[0];
  return {
    // Scalars: the local device has unsaved edits, so its values win.
    name: local.name || server.name,
    department: local.department ?? server.department,
    schedule: local.schedule ?? server.schedule,
    // Schedule periods: union by validFrom, local wins on a collision.
    schedules: mergePeriods(
      parsePeriods(server.schedules) ?? [],
      parsePeriods(local.schedules) ?? [],
    ),
    reportingMode: "schedule",
    flexBaseMinutes: local.flexBaseMinutes,
    flexBaseDate: local.flexBaseDate,
    friskvardMinPerWeek: local.friskvardMinPerWeek ?? server.friskvardMinPerWeek,
    flexAdjustments: mergeFlexAdjustments(server.flexAdjustments, local.flexAdjustments),
    vacation: parseVacation(local.vacation) ?? parseVacation(server.vacation),
    trackingStartDate,
    // A session checked out in the cloud is never re-opened by a stale open copy here.
    sessions: mergeById(
      (server.sessions ?? []) as Session[],
      ((local.sessions ?? []) as Session[]).filter(
        (l) =>
          l.checkOut !== undefined ||
          !((server.sessions ?? []) as Session[]).some((s) => s.id === l.id && s.checkOut),
      ),
    ).sort((a, b) => a.checkIn - b.checkIn),
    absences: mergeById(
      (server.absences ?? []) as AbsenceEntry[],
      (local.absences ?? []) as AbsenceEntry[],
    ),
    expenses: mergeById(
      (server.expenses ?? []) as ExpenseEntry[],
      (local.expenses ?? []) as ExpenseEntry[],
    ),
    // travel: union by id (local wins); travelRules: local wins.
    ...mergeTravelState(server, local),
    tripPresets: mergePresets(
      parseTripPresets(server.tripPresets),
      parseTripPresets(local.tripPresets),
    ),
    expensePresets: mergePresets(
      parseExpensePresets(server.expensePresets),
      parseExpensePresets(local.expensePresets),
    ),
    scheduleExceptions: {
      ...((server.scheduleExceptions as Record<string, ScheduleException>) ?? {}),
      ...((local.scheduleExceptions as Record<string, ScheduleException>) ?? {}),
    },
    // confirmedDays/lockedMonths: union; dayAdjustments: union by date, local wins;
    // auditLog: union by at+action, sorted; autoLunchThresholdMin: local wins.
    ...mergeDayStatusState(server, local),
  };
}

// ─── Main App ─────────────────────────────────────────────────
// The shell: state, persistence, sync and the bottom navigation. What each tab shows lives
// in src/views/ (Today, Calendar, Report, More); the sheets that edit a day live in
// src/components/.
type View = "today" | "calendar" | "report" | "more";

export default function PunchClock() {
  // Read localStorage once, synchronously, before the first render. Loading in an
  // effect instead used to let the save-effect fire with empty defaults first.
  // Demo mode (?demo=1) is decided once per page load; leaving it is a full navigation.
  const [demo] = useState(() => isDemoSearch(window.location.search));
  const [debugMode] = useDebugMode();
  const bootRef = useRef<StorageShape | null>(null);
  if (bootRef.current === null) bootRef.current = load(demo);
  const boot = bootRef.current;

  const [name, setName] = useState(boot.name);
  const [schedules, setSchedules] = useState<SchedulePeriod[]>(boot.schedules);
  const [reportingMode, setReportingMode] = useState<ReportingMode | undefined>(boot.reportingMode);
  const [autoLunchThresholdMin, setAutoLunchThresholdMin] = useState(boot.autoLunchThresholdMin);
  const [minBreak, setMinBreak] = useState<MinBreakRule | null>(boot.minBreak ?? null);
  // Fixed hour, or this device's hidden `?startflex=` override (src/lib/startFlex.ts).
  const [startFlexMin, setStartFlexMin] = useState<number>(readStartFlexMin);
  const [friskvardMinPerWeek, setFriskvardMinPerWeek] = useState(boot.friskvardMinPerWeek);
  const [friskvardSheet, setFriskvardSheet] = useState(false);
  const [confirmedDays, setConfirmedDays] = useState<Record<string, true>>(
    boot.confirmedDays ?? {},
  );
  const [lockedMonths, setLockedMonths] = useState<Record<string, LockedMonth>>(
    boot.lockedMonths ?? {},
  );
  const [dayAdjustments, setDayAdjustments] = useState<Record<string, DayAdjustment>>(
    boot.dayAdjustments ?? {},
  );
  const [auditLog, setAuditLog] = useState<AuditEntry[]>(boot.auditLog ?? []);
  const [vacation, setVacation] = useState<VacationSettings | undefined>(boot.vacation);
  const [vacationSheet, setVacationSheet] = useState(false);
  const [department, setDepartment] = useState<string | undefined>(boot.department);
  const [onboardingDone, setOnboardingDone] = useState(boot.onboardingDone);
  const [sessions, setSessions] = useState<Session[]>(boot.sessions);
  const [absences, setAbsences] = useState<AbsenceEntry[]>(boot.absences);
  const [, setTick] = useState(0);
  const [view, setView] = useState<View>("today");
  const [addModal, setAddModal] = useState(false);
  const [absenceModal, setAbsenceModal] = useState(false);
  const [scheduleModal, setScheduleModal] = useState(false);
  const [settingsModal, setSettingsModal] = useState(false);
  const [addForDate, setAddForDate] = useState<string | null>(null);
  const [absenceForDate, setAbsenceForDate] = useState<string | null>(null);
  const [adjustDate, setAdjustDate] = useState<string | null>(null);
  const [editSession, setEditSession] = useState<Session | null>(null);
  const [shortWarn, setShortWarn] = useState(false);
  const [expenses, setExpenses] = useState<ExpenseEntry[]>(boot.expenses ?? []);
  // Restid: edited in "Justera dag" (TravelTimeEditor) and Mer → Restidsregler; both load, save and sync.
  const [travel, setTravel] = useState<TravelEntry[]>(boot.travel ?? []);
  const [travelRules, setTravelRules] = useState<TravelRules>(
    boot.travelRules ?? DEFAULT_TRAVEL_RULES,
  );
  const [tripPresets, setTripPresets] = useState<TripPreset[]>(boot.tripPresets ?? []);
  const [expensePresets, setExpensePresets] = useState<ExpensePreset[]>(boot.expensePresets ?? []);
  const [expenseModal, setExpenseModal] = useState(false);
  const [flexBaseMinutes, setFlexBaseMinutes] = useState(boot.flexBaseMinutes ?? 0);
  // The balance above is at the END of this day (Excel import "Saldon"); flex accrues after it.
  const [flexBaseDate, setFlexBaseDate] = useState<string | undefined>(boot.flexBaseDate);
  const [flexAdjustments, setFlexAdjustments] = useState<FlexAdjustment[]>(
    boot.flexAdjustments ?? [],
  );
  const [importModal, setImportModal] = useState(false);
  const [trackingStartDate, setTrackingStartDate] = useState<string | undefined>(
    boot.trackingStartDate,
  );
  const [scheduleExceptions, setScheduleExceptions] = useState<Record<string, ScheduleException>>(
    boot.scheduleExceptions ?? {},
  );
  const [exceptionModal, setExceptionModal] = useState<string | null>(null); // YYYY-MM-DD being edited
  const [flexBreakdownOpen, setFlexBreakdownOpen] = useState(false);
  const [latePunchoutOpen, setLatePunchoutOpen] = useState(false);
  // A first check-in outside the "Flexibel starttid" window waits here for the user's choice.
  // `source` is set only for a URL action, which is remembered for the dedupe and toasted.
  const [startPrompt, setStartPrompt] = useState<{
    check: StartCheck;
    source?: ActionSource;
  } | null>(null);
  // "Stämpla ut" with no check-in today asks "När började du?" first.
  const [whenStartedOpen, setWhenStartedOpen] = useState(false);
  const [confirmSheet, setConfirmSheet] = useState<{
    kind: "confirm" | "unlock";
    month: string;
  } | null>(null);
  const [focusExpenses, setFocusExpenses] = useState(false);
  // "Gå igenom månaden": opens Kalender on a month in "Välj dagar" mode; `n` remounts it.
  const [calendarOpen, setCalendarOpen] = useState<{ month: string; n: number } | null>(null);
  // Leaving the tab forgets it, so the nav opens the calendar as usual next time.
  useEffect(() => {
    if (view !== "calendar") setCalendarOpen(null);
  }, [view]);
  // Demo never reads the sync keys: no token, no revision, no error log.
  const [syncToken, setSyncToken] = useState<string | null>(() =>
    demo ? null : localStorage.getItem(SYNC_TOKEN_KEY),
  );
  const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "pulling" | "ok" | "error">(
    "idle",
  );
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const [syncFailure, setSyncFailure] = useState<SyncFailure | null>(
    () => (demo ? null : readSyncErrorLog()[0]) ?? null,
  );
  const [syncErrorLog, setSyncErrorLog] = useState<SyncFailure[]>(() =>
    demo ? [] : readSyncErrorLog(),
  );
  // A dismissed banner stays hidden until the *next* failure — a red bar you can
  // never get rid of is worse than one that comes back when it matters.
  const [bannerHiddenFor, setBannerHiddenFor] = useState<number | null>(null);
  const [syncHelpOpen, setSyncHelpOpen] = useState(false);
  const [syncModal, setSyncModal] = useState(false);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Sync bookkeeping ──
  // syncRev      last server revision this device has seen (pushed or pulled)
  // dirty        local edits the server has not acknowledged (survives reloads)
  // hydrated     we have read the server at least once this session → safe to push
  // suppressPush the next save-effect run comes from applying server data, not the user
  // stateRef     latest payload, so timers/listeners never push a stale closure
  const syncRevRef = useRef<number>(
    demo ? 0 : Number(localStorage.getItem(SYNC_REV_KEY) ?? 0) || 0,
  );
  const dirtyRef = useRef<boolean>(demo ? false : localStorage.getItem(SYNC_DIRTY_KEY) === "1");
  const hydratedRef = useRef(false);
  const suppressPushRef = useRef(false);
  const pullingRef = useRef(false);
  const stateRef = useRef<SyncState | null>(null);
  const syncTokenRef = useRef<string | null>(null);
  // Single choke point for "may we talk to the server": never in demo, never without a token.
  syncTokenRef.current = shouldSync(demo, syncToken) ? syncToken : null;
  const [automationModal, setAutomationModal] = useState(false);
  const [pendingAction, setPendingAction] = useState<ParsedAction | null>(null);
  const [confirmAction, setConfirmAction] = useState<ParsedAction | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Schedule banners ("you start at 08:00 — check in?") are dismissible per day.
  const [bannerDismissed, setBannerDismissed] = useState<string>(
    () => (demo ? "" : localStorage.getItem("punchclock_banner_dismissed")) ?? "",
  );

  function dismissBanner(kind: "start" | "end") {
    // Keep today's dismissals only — yesterday's are irrelevant tomorrow.
    const keys = bannerDismissed.split(",").filter((k) => k.startsWith(todayStr()));
    keys.push(`${todayStr()}:${kind}`);
    const next = keys.join(",");
    if (!demo) localStorage.setItem("punchclock_banner_dismissed", next);
    setBannerDismissed(next);
  }

  function showToast(msg: string) {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }

  useEffect(() => {
    const t = setInterval(() => {
      setTick((x) => x + 1);

      // NOTIFICATION HOOK — fires every 10 s.
      // To add smart start/stop reminders, check here:
      //   const key  = dayKeyOf(new Date());
      //   const cfg  = schedule[key];           // has cfg.startTime / cfg.endTime
      //   const now  = new Date().toTimeString().slice(0, 5);  // "HH:MM"
      //   if (!isIn && cfg.active && now === cfg.startTime)
      //     → prompt "Your schedule says you start at HH:MM — start the timer?"
      //   if ( isIn && cfg.active && now === cfg.endTime)
      //     → prompt "You usually finish at HH:MM — stop the timer?"
      // Requires notification permission + a persistent "already prompted today" flag.
    }, 10000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    // ?action=in|out|toggle from a QR code / NFC tag / WiFi automation.
    // Parked in state and executed by the effect below once onboarding is done.
    const flexOverride = consumeStartFlexFromUrl();
    if (flexOverride !== null) setStartFlexMin(flexOverride);
    const urlAction = consumeActionFromUrl();
    // A QR/NFC punch must never land in the demo (and the dedupe key is a real-app key).
    if (urlAction && !demo) setPendingAction(urlAction);
  }, [demo]);

  useEffect(() => {
    if (!pendingAction || !onboardingDone) return;
    const a = pendingAction;
    setPendingAction(null);
    executeAction(a);
  }, [pendingAction, onboardingDone]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Sync engine ─────────────────────────────────────────────
  function rememberRev(rev: number) {
    syncRevRef.current = rev;
    try {
      localStorage.setItem(SYNC_REV_KEY, String(rev));
    } catch {
      /* ignore */
    }
  }

  /** Record a failed sync call so the banner, the help panel and the felanmälan agree. */
  function noteSyncFailure(e: unknown) {
    const api = e instanceof SyncApiError ? e : null;
    const failure: SyncFailure = {
      at: Date.now(),
      status: api?.status ?? 0,
      path: api?.path ?? "/api/sync",
      method: api?.method ?? "GET",
      message: (e as Error)?.message ?? "Okänt fel",
      online: typeof navigator === "undefined" ? true : navigator.onLine,
      code: api?.code,
    };
    setSyncFailure(failure);
    setSyncErrorLog(logSyncFailure(failure));
    setSyncStatus("error");
  }

  function clearSyncFailure() {
    setSyncFailure(null);
    setBannerHiddenFor(null);
  }

  function markDirty(dirty: boolean) {
    dirtyRef.current = dirty;
    try {
      if (dirty) localStorage.setItem(SYNC_DIRTY_KEY, "1");
      else localStorage.removeItem(SYNC_DIRTY_KEY);
    } catch {
      /* ignore */
    }
  }

  /** Write the server's copy into local state. Does not trigger a push. */
  function applyRemoteState(s: SyncState, opts: { push?: boolean } = {}) {
    suppressPushRef.current = !opts.push;
    setName(s.name ?? "");
    setDepartment(s.department);
    setSchedules(
      migrateSchedules({
        schedules: s.schedules,
        schedule: s.schedule,
        trackingStartDate: s.trackingStartDate,
      }),
    );
    // A payload without the day-status fields (older build) gets the same defaults as
    // load(): its own stored mode, else "punch" when it has sessions.
    const ds = migrateDayStatusState(s);
    setReportingMode(ds.reportingMode);
    setAutoLunchThresholdMin(ds.autoLunchThresholdMin);
    setMinBreak(ds.minBreak);
    setFriskvardMinPerWeek(s.friskvardMinPerWeek);
    setConfirmedDays(ds.confirmedDays);
    setLockedMonths(ds.lockedMonths);
    setDayAdjustments(ds.dayAdjustments);
    setAuditLog(ds.auditLog);
    setSessions((s.sessions ?? []) as Session[]);
    setAbsences((s.absences ?? []) as AbsenceEntry[]);
    // A payload from an older build may still hold "Resetimmar" expenses: migrate them too.
    const ts = migrateTravelState(s);
    setExpenses(ts.expenses);
    setTravel(ts.travel);
    setTravelRules(ts.travelRules);
    setTripPresets(parseTripPresets(s.tripPresets));
    setExpensePresets(parseExpensePresets(s.expensePresets));
    setFlexBaseMinutes(typeof s.flexBaseMinutes === "number" ? s.flexBaseMinutes : 0);
    setFlexBaseDate(isYmd(s.flexBaseDate) ? s.flexBaseDate : undefined);
    setFlexAdjustments(parseFlexAdjustments(s.flexAdjustments));
    setVacation(parseVacation(s.vacation));
    setTrackingStartDate(s.trackingStartDate);
    setScheduleExceptions(
      s.scheduleExceptions &&
        typeof s.scheduleExceptions === "object" &&
        !Array.isArray(s.scheduleExceptions)
        ? (s.scheduleExceptions as Record<string, ScheduleException>)
        : {},
    );
  }

  async function pushNow() {
    const token = syncTokenRef.current;
    const payload = stateRef.current;
    if (!token || !payload || !hydratedRef.current) return;
    setSyncStatus("syncing");
    try {
      const rev = await syncPush(token, payload, syncRevRef.current);
      rememberRev(rev);
      saveSyncBase(payload);
      // An edit made while the request was in flight is still unsent.
      if (stateRef.current === payload) markDirty(false);
      setSyncedAt(Date.now());
      clearSyncFailure();
      setSyncStatus("ok");
    } catch (e) {
      // Another device wrote first: fetch, merge and let the merged state go up instead.
      if (e instanceof SyncApiError && e.code === "CONFLICT") void pullNow();
      else noteSyncFailure(e);
    }
  }

  function pushSoon(delay = 3000) {
    if (!syncTokenRef.current || !hydratedRef.current) return;
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(() => {
      void pushNow();
    }, delay);
  }

  /**
   * Read the server and reconcile. This is what makes the sync two-way: without it
   * a device only ever pushed, so whichever device you opened last silently
   * overwrote the other one's day.
   */
  async function pullNow(opts: { manual?: boolean } = {}) {
    const token = syncTokenRef.current;
    if (!token || pullingRef.current) return;
    pullingRef.current = true;
    setSyncStatus("pulling");
    try {
      const { state, updatedAt } = await syncPull(token);
      if (!state) {
        // Account exists but has never been written to — this device seeds it.
        hydratedRef.current = true;
        rememberRev(updatedAt);
        clearSyncFailure();
        setSyncStatus("ok");
        if (opts.manual) showToast("Molnet är tomt ännu — dina data laddas upp.");
        pushSoon(0);
        return;
      }
      const changed = updatedAt !== syncRevRef.current;
      const local = stateRef.current;
      hydratedRef.current = true;
      rememberRev(updatedAt);
      let merged = false;
      if (changed || opts.manual) {
        if (dirtyRef.current && local) {
          // Both sides moved: keep everything. The save effect pushes the union back
          // once React has committed it — pushing here would send the pre-merge state.
          merged = true;
          const base = loadSyncBase();
          const next = base ? mergeThreeWay(base, state, local) : mergeSyncState(state, local);
          saveSyncBase(state);
          applyRemoteState(next, { push: true });
          if (opts.manual) showToast("Data hämtad och sammanslagen med dina lokala ändringar.");
        } else {
          saveSyncBase(state);
          applyRemoteState(state);
          markDirty(false);
          if (opts.manual) showToast(changed ? "Data hämtad från molnet." : "Redan uppdaterad.");
        }
      }
      setSyncedAt(Date.now());
      clearSyncFailure();
      setSyncStatus("ok");
      // Edits made while offline / before hydration: get them up now.
      if (!merged && dirtyRef.current) pushSoon(0);
    } catch (e) {
      noteSyncFailure(e);
      if (opts.manual)
        showToast(
          "Kunde inte hämta: " +
            explainSyncError({
              at: Date.now(),
              status: e instanceof SyncApiError ? e.status : 0,
              path: "",
              method: "",
              message: (e as Error).message,
              online: typeof navigator === "undefined" ? true : navigator.onLine,
              code: e instanceof SyncApiError ? e.code : undefined,
            }).headline.toLowerCase(),
        );
    } finally {
      pullingRef.current = false;
    }
  }

  // Persist locally on every change, then push (once we know what the server holds).
  useEffect(() => {
    const legacySchedule = legacyScheduleOf(schedules, ymdLocal(new Date()));
    save(
      {
        name,
        schedule: legacySchedule,
        schedules,
        reportingMode,
        department,
        onboardingDone,
        sessions,
        absences,
        expenses,
        travel,
        travelRules,
        tripPresets,
        expensePresets,
        flexBaseMinutes,
        flexBaseDate,
        flexAdjustments,
        vacation,
        trackingStartDate,
        scheduleExceptions,
        autoLunchThresholdMin,
        minBreak,
        friskvardMinPerWeek,
        confirmedDays,
        lockedMonths,
        dayAdjustments,
        auditLog,
      },
      demo,
    );
    const previous = stateRef.current;
    stateRef.current = {
      name,
      schedule: legacySchedule,
      schedules,
      reportingMode,
      department,
      sessions,
      absences,
      expenses,
      travel,
      travelRules,
      tripPresets,
      expensePresets,
      flexBaseMinutes,
      flexBaseDate,
      flexAdjustments,
      vacation,
      trackingStartDate,
      scheduleExceptions,
      autoLunchThresholdMin,
      minBreak,
      friskvardMinPerWeek,
      confirmedDays,
      lockedMonths,
      dayAdjustments,
      auditLog,
    };
    if (!shouldSync(demo, syncToken)) return;
    if (suppressPushRef.current) {
      suppressPushRef.current = false;
      return;
    }
    // Opening the app is not an edit. Marking it as one let a stale copy overwrite the cloud.
    if (!previous || sameValue(previous, stateRef.current)) return;
    markDirty(true);
    pushSoon();
  }, [
    name,
    schedules,
    reportingMode,
    department,
    onboardingDone,
    sessions,
    absences,
    expenses,
    travel,
    travelRules,
    tripPresets,
    expensePresets,
    flexBaseMinutes,
    flexBaseDate,
    flexAdjustments,
    vacation,
    trackingStartDate,
    scheduleExceptions,
    autoLunchThresholdMin,
    minBreak,
    friskvardMinPerWeek,
    confirmedDays,
    lockedMonths,
    dayAdjustments,
    auditLog,
    syncToken,
    demo,
  ]);

  // Pull when the app opens with a token, and whenever it comes back to the
  // foreground or regains network — that is when the other device's changes land.
  useEffect(() => {
    if (!shouldSync(demo, syncToken)) return;
    void pullNow();
    const onVisible = () => {
      if (document.visibilityState === "visible") void pullNow();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [syncToken]); // eslint-disable-line react-hooks/exhaustive-deps

  // Don't leave a queued push behind when the tab goes away.
  useEffect(() => {
    const flush = () => {
      // Demo leaves nothing behind once the page goes away.
      if (demo) {
        try {
          localStorage.removeItem(DEMO_STORAGE_KEY);
        } catch {
          /* ignore */
        }
        return;
      }
      if (dirtyRef.current) void pushNow();
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden" && !demo && dirtyRef.current) void pushNow();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const todayDate = todayStr();
  const activeSession = sessions.find((s) => !s.checkOut);
  const todaySessions = sessions.filter((s) => ymdLocal(new Date(s.checkIn)) === todayDate);
  const isIn = !!activeSession;
  // One way of reporting for everyone (1.10.0): unregistered days are "unconfirmed".
  const resolvedMode: ReportingMode = "schedule";
  const todayCfg = getEffectiveDayConfig(todayDate, schedules, scheduleExceptions);

  // Large phones and desktop show the calendar under Idag (one scroll); the Kalender tab
  // then scrolls to it instead of switching view (hooks/useMediaQuery.ts).
  const calendarUnderToday = useMediaQuery(CALENDAR_UNDER_TODAY_QUERY);
  const calRef = useRef<HTMLElement | null>(null);
  const [calInView, setCalInView] = useState(false);
  const [navTick, setNavTick] = useState(0);
  const prevViewRef = useRef<View>(view);
  const shownView: View = calendarUnderToday && view === "calendar" ? "today" : view;

  // Keep the scroll position of one tab from leaking into the next. With the calendar under
  // Idag, Idag and Kalender are two anchors on one page: scroll smoothly between them.
  const mainRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const prev = prevViewRef.current;
    prevViewRef.current = view;
    const samePage =
      calendarUnderToday &&
      (prev === "today" || prev === "calendar") &&
      (view === "today" || view === "calendar");
    const behavior: ScrollBehavior = samePage ? "smooth" : "auto";
    if (calendarUnderToday && view === "calendar") {
      calRef.current?.scrollIntoView({ block: "start", behavior });
    } else {
      mainRef.current?.scrollTo({ top: 0, behavior });
    }
  }, [view, navTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Which of Idag / Kalender the nav highlights while the two share a page.
  useEffect(() => {
    const el = calRef.current;
    const root = mainRef.current;
    if (!calendarUnderToday || shownView !== "today" || !el || !root) {
      setCalInView(false);
      return;
    }
    const io = new IntersectionObserver(([e]) => setCalInView(e.isIntersecting), {
      root,
      rootMargin: "0px 0px -55% 0px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [calendarUnderToday, shownView]);
  const activeNav: View =
    calendarUnderToday && shownView === "today" ? (calInView ? "calendar" : "today") : view;

  function goTo(key: View) {
    setFocusExpenses(false);
    setView(key);
    setNavTick((n) => n + 1);
  }

  function handlePunch() {
    if (isIn && activeSession) {
      const elapsed = now() - activeSession.checkIn;
      if (elapsed < SHORT_SESSION_THRESHOLD_MS) {
        setShortWarn(true);
        return;
      }
      if (elapsed > lateThresholdMs(todayCfg)) {
        setLatePunchoutOpen(true);
        return;
      }
      doCheckOut();
    } else {
      requestCheckIn();
    }
  }

  /** The "Stämpla ut" button: check out, or ask when the day began if nobody checked in. */
  function handleCheckOut() {
    if (isIn) {
      handlePunch();
      return;
    }
    if (blockIfLocked(todayDate)) return;
    setWhenStartedOpen(true);
  }

  function handleWhenStarted(startMs: number) {
    setWhenStartedOpen(false);
    const s = sessionUntilNow(startMs, now(), crypto.randomUUID());
    if (!s) {
      showToast("Starttiden måste vara minst 5 minuter före nu.");
      return;
    }
    addSessions([s]);
    showToast(`Utstämplad ${fmtTime(s.checkOut ?? now())} (start ${fmtTime(s.checkIn)})`);
  }

  /**
   * Check in now, or ask for a start time first when it is far from the schedule.
   * `source` = a URL action (QR / NFC / WiFi / shortcut); the button passes none.
   */
  function requestCheckIn(source?: ActionSource) {
    const check = startFlexCheck({
      flexMin: startFlexMin,
      cfg: todayCfg,
      date: todayDate,
      nowMs: now(),
      hasSessionToday: todaySessions.length > 0,
    });
    if (check) setStartPrompt({ check, source });
    else checkInAndReport(source);
  }

  function handleStartChoice(startMs: number | undefined) {
    if (!startPrompt) return;
    setStartPrompt(null);
    checkInAndReport(startPrompt.source, startMs);
  }

  /** Check in; a URL action is also remembered for the 2-minute dedupe and toasted. */
  function checkInAndReport(source?: ActionSource, atMs?: number) {
    doCheckIn(source, atMs);
    if (!source) return;
    rememberAction("in");
    showToast(`Incheckad ${fmtTime(atMs ?? now())} via ${SOURCE_META[source].label}`);
  }

  function doCheckIn(source?: ActionSource, atMs?: number) {
    const checkInTime = atMs ?? now();
    if (!trackingStartDate) {
      setTrackingStartDate(ymdLocal(new Date(checkInTime)));
    }
    setSessions((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        checkIn: checkInTime,
        checkOut: null,
        manual: atMs !== undefined,
        ...(source ? { source } : {}),
      },
    ]);
  }

  // Execute a URL action (QR / NFC / WiFi / shortcut) schedule-aware:
  // duplicates within 2 min are swallowed (WiFi flapping, double scans) and an
  // auto check-in on a day the schedule marks as free asks for confirmation.
  function executeAction(a: ParsedAction, confirmed = false) {
    const meta = SOURCE_META[a.source];
    const resolved: "in" | "out" = a.action === "toggle" ? (isIn ? "out" : "in") : a.action;

    if (resolved === "in") {
      if (isIn) {
        showToast("Du är redan incheckad");
        return;
      }
      if (isDuplicateAction("in")) {
        showToast("Incheckning ignorerad — nyss utförd");
        return;
      }
      if (!todayCfg.active && !confirmed) {
        setConfirmAction(a);
        return;
      }
      requestCheckIn(a.source);
    } else {
      if (!activeSession) {
        showToast("Du är inte incheckad");
        return;
      }
      if (isDuplicateAction("out")) {
        showToast("Utcheckning ignorerad — nyss utförd");
        return;
      }
      const elapsed = now() - activeSession.checkIn;
      if (elapsed < SHORT_SESSION_THRESHOLD_MS) {
        setShortWarn(true);
        return;
      }
      if (elapsed > lateThresholdMs(todayCfg)) {
        setLatePunchoutOpen(true);
        return;
      }
      rememberAction("out");
      doCheckOut();
      showToast(`Utcheckad ${fmtTime(now())} via ${meta.label}`);
    }
  }

  function handleLatePunchoutSave(endTime: number) {
    if (!activeSession) return;
    warnOverlap(activeSession, endTime);
    setSessions((prev) =>
      prev.map((s) => (s.id === activeSession.id ? { ...s, checkOut: endTime } : s)),
    );
    setLatePunchoutOpen(false);
  }

  /** A punch is never refused, but say so when it lands on top of other time. */
  function warnOverlap(session: Session, checkOut: number) {
    if (overlapping({ ...session, checkOut }, sessions, checkOut).length > 0) {
      showToast("Passet överlappar annan tid – kontrollera dagen under Att åtgärda.");
    }
  }

  function doCheckOut() {
    if (!activeSession) return;
    warnOverlap(activeSession, now());
    setSessions((prev) =>
      prev.map((s) => (s.id === activeSession.id ? { ...s, checkOut: now() } : s)),
    );
    setShortWarn(false);
  }

  function doDiscardShort() {
    if (!activeSession) return;
    setSessions((prev) => prev.filter((s) => s.id !== activeSession.id));
    setShortWarn(false);
  }

  // ── Locked months, flex anchor ──────────────────────────────
  // A locked month blocks every edit of its days (adjust, "Enligt schema", sessions,
  // absences). Live punching today stays allowed even in a locked month: a punch records
  // the time as it happens, evaluateDay already lets registered days keep their real
  // values in a locked month, and blocking the clock for the rest of a month confirmed
  // early (from the 25th) would make the app unusable. The Today view says so.
  const isLocked = (date: string) => isDayLocked(date, { lockedMonths });

  function blockIfLocked(date: string): boolean {
    if (!isLocked(date)) return false;
    showToast("Månaden är låst. Lås upp den för att ändra dagen.");
    return true;
  }

  function rangeLocked(start: string, end: string): boolean {
    for (let d = start, n = 0; d <= end && n < 3700; d = addDaysStr(d, 1), n++) {
      if (isLocked(d)) return true;
    }
    return false;
  }

  /**
   * Schedule-mode users never punch, so nothing else would set the flex start. The first
   * registration (Enligt schema, adjustment, confirmation, time, absence) anchors it; an
   * existing anchor is never moved.
   */
  function anchorTracking(date: string) {
    setTrackingStartDate((prev) => nextTrackingStart(prev, date, todayStr()));
  }

  // ── Day edits ───────────────────────────────────────────────
  function addSessions(list: Session[]) {
    if (list.length === 0) return;
    const first = list.map((s) => ymdLocal(new Date(s.checkIn))).sort()[0];
    anchorTracking(first);
    setSessions((prev) => [...prev, ...list]);
  }

  function handleSaveEdit(updated: Session) {
    if (blockIfLocked(ymdLocal(new Date(updated.checkIn)))) return;
    setSessions((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    setEditSession(null);
  }

  function handleSaveAbsence(entry: AbsenceEntry) {
    if (rangeLocked(entry.startDate, entry.endDate)) {
      showToast("Perioden innehåller dagar i en låst månad. Lås upp månaden först.");
      return;
    }
    anchorTracking(entry.startDate);
    setAbsences((prev) => [...prev, entry]);
    setAbsenceModal(false);
    setAbsenceForDate(null);
  }

  function handleSaveException(dateStr: string, exc: ScheduleException | null) {
    setScheduleExceptions((prev) => {
      const next = { ...prev };
      if (exc === null) delete next[dateStr];
      else next[dateStr] = exc;
      return next;
    });
    setExceptionModal(null);
  }

  function handleSaveAdjustment(adj: DayAdjustment) {
    if (blockIfLocked(adj.date)) return;
    anchorTracking(adj.date);
    setDayAdjustments((prev) => ({ ...prev, [adj.date]: adj }));
    setAdjustDate(null);
    showToast("Dagen är justerad.");
  }

  // Manual flex adjustments ("Justera saldo" in the flex sheet). Blocked in a locked month
  // like every other edit of a day.
  function addFlexAdjustment(adj: FlexAdjustment) {
    if (blockIfLocked(adj.date)) return;
    setFlexAdjustments((prev) => parseFlexAdjustments([...prev, adj]));
    showToast(`Flexsaldot är justerat ${fmtSignedDuration(adj.minutes)}.`);
  }
  function deleteFlexAdjustment(adj: FlexAdjustment) {
    if (blockIfLocked(adj.date)) return;
    setFlexAdjustments((prev) => prev.filter((a) => a.id !== adj.id));
  }

  function handleSaveExpense(entry: ExpenseEntry, preset?: ExpensePreset) {
    setExpenses((prev) => [...prev, entry]);
    if (preset) {
      setExpensePresets((prev) => upsertPreset(prev, preset));
      showToast(`Sparad som återkommande utgift: ${preset.name}`);
    }
    setExpenseModal(false);
  }
  function handleDeleteExpense(id: string) {
    setExpenses((prev) => prev.filter((e) => e.id !== id));
  }

  function runConfirmMonth(month: string) {
    const res = confirmMonth(month, flexCtx, { at: Date.now(), by: name, auditLog });
    if (res.ok) {
      anchorTracking(todayStr());
      setLockedMonths(res.lockedMonths);
      setAuditLog(res.auditLog);
      showToast(`${monthTitle(month)} är bekräftad och låst.`);
    } else if (res.reason === "missing-days") {
      const n = res.missingDays.length;
      showToast(
        `${n} ${n === 1 ? "dag saknas" : "dagar saknas"} — fyll i ${n === 1 ? "den" : "dem"} först.`,
      );
    } else if (res.reason === "unreviewed-days") {
      const n = res.unreviewedDays.length;
      showToast(
        `${n} ${n === 1 ? "dag är inte genomgången" : "dagar är inte genomgångna"} — markera ${n === 1 ? "den" : "dem"} först.`,
      );
    } else if (res.reason === "locked") {
      showToast("Månaden är redan låst.");
    } else if (res.reason === "future") {
      showToast("Månaden har inte börjat än.");
    }
    setConfirmSheet(null);
  }

  function runUnlockMonth(month: string) {
    const res = unlockMonth(month, { lockedMonths, auditLog }, { at: Date.now() });
    if (res.ok) {
      setLockedMonths(res.lockedMonths);
      setAuditLog(res.auditLog);
      showToast(`${monthTitle(month)} är upplåst.`);
    }
    setConfirmSheet(null);
  }

  const actions: DayActions = {
    enligtSchema(date) {
      if (blockIfLocked(date)) return;
      const r = confirmDay(date, { lockedMonths, confirmedDays });
      if (!r.ok) return;
      anchorTracking(date);
      setConfirmedDays(r.confirmedDays);
      showToast("Bekräftad enligt schema");
    },
    undoSchema(date) {
      if (blockIfLocked(date)) return;
      const r = unconfirmDay(date, { lockedMonths, confirmedDays });
      if (r.ok) setConfirmedDays(r.confirmedDays);
    },
    adjust(date) {
      if (blockIfLocked(date)) return;
      setAdjustDate(date);
    },
    absence(date) {
      if (blockIfLocked(date)) return;
      setAbsenceForDate(date);
    },
    addTime(date) {
      if (blockIfLocked(date)) return;
      setAddForDate(date);
    },
    editSession(s) {
      if (blockIfLocked(ymdLocal(new Date(s.checkIn)))) return;
      setEditSession(s);
    },
    deleteSession(id) {
      const s = sessions.find((x) => x.id === id);
      if (s && blockIfLocked(ymdLocal(new Date(s.checkIn)))) return;
      setSessions((prev) => prev.filter((x) => x.id !== id));
    },
    deleteAbsence(a) {
      if (rangeLocked(a.startDate, a.endDate)) {
        showToast("Perioden innehåller dagar i en låst månad. Lås upp månaden först.");
        return;
      }
      setAbsences((prev) => prev.filter((x) => x.id !== a.id));
    },
    editException(date) {
      if (blockIfLocked(date)) return;
      setExceptionModal(date);
    },
    confirmMonth: (month) => setConfirmSheet({ kind: "confirm", month }),
    unlockMonth: (month) => setConfirmSheet({ kind: "unlock", month }),
    removeAdjustment(date) {
      if (blockIfLocked(date)) return;
      setDayAdjustments((prev) => {
        const next = { ...prev };
        delete next[date];
        return next;
      });
      setAdjustDate(null);
    },
    bulkStatus(days, status) {
      const r = applyBulkStatus(days, status, {
        absences,
        confirmedDays,
        lockedMonths,
        schedule: schedules,
        exceptions: scheduleExceptions,
        today: todayStr(),
      });
      const n = r.changed.length;
      if (n > 0) {
        if (status.kind !== "clear") anchorTracking(r.changed[0]);
        setAbsences(r.absences);
        setConfirmedDays(r.confirmedDays);
      }
      const dagar = (k: number) => `${k} ${k === 1 ? "dag" : "dagar"}`;
      const what =
        status.kind === "ok"
          ? "OK"
          : status.kind === "absence"
            ? ABSENCE_META[status.category].label
            : "Status borttagen";
      const notes: string[] = [];
      // Days off inside an absence period are part of it, so only "OK" reports them.
      if (status.kind === "ok" && r.skipped.off.length) {
        notes.push(`${dagar(r.skipped.off.length)} utan schema`);
      }
      if (r.skipped.future.length) notes.push(`${dagar(r.skipped.future.length)} framåt i tiden`);
      if (r.skipped.locked.length) notes.push(`${dagar(r.skipped.locked.length)} i låst månad`);
      showToast(
        n > 0
          ? `${what} på ${dagar(n)}${notes.length ? ` · hoppade över ${notes.join(", ")}` : ""}`
          : `Inget ändrades${notes.length ? ` · ${notes.join(", ")}` : ""}`,
      );
    },
    reviewMonth(month) {
      setCalendarOpen((prev) => ({ month, n: (prev?.n ?? 0) + 1 }));
      setView("calendar");
      setNavTick((n) => n + 1);
    },
  };

  /** Leave the demo: drop its key and reload the real app (same address, without ?demo=1). */
  function exitDemo() {
    try {
      localStorage.removeItem(DEMO_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    window.location.assign(exitDemoUrl(window.location));
  }

  function handleOnboardingComplete(result: OnboardingResult) {
    if (result.syncToken) {
      localStorage.setItem(SYNC_TOKEN_KEY, result.syncToken);
      setSyncToken(result.syncToken);
    }
    if (result.syncUsername) {
      localStorage.setItem(SYNC_USERNAME_KEY, result.syncUsername);
    }
    if (result.restoredState) {
      // The server copy is the truth here — the user asked to restore it.
      adoptRestoredState(result.restoredState, result.syncRev ?? 0, {
        fallbackName: result.name,
        fallbackSchedule: result.schedule,
        fallbackDepartment: result.department,
      });
    } else {
      setName(result.name);
      setSchedules([
        result.rotation
          ? {
              ...periodFromWeek(result.schedule),
              anchorMonday: result.rotation.anchorMonday,
              rotation: { weeks: result.rotation.weeks },
            }
          : periodFromWeek(result.schedule),
      ]);
      setDepartment(result.department);
      if (result.reportingMode) setReportingMode(result.reportingMode);
      // Enligt schema users never punch, so nothing else would start the flex clock.
      setTrackingStartDate((prev) => prev ?? todayStr());
    }
    setOnboardingDone(true);
  }

  /** Replace everything local with a state fetched from the server (restore / login). */
  function adoptRestoredState(
    s: SyncState,
    rev: number,
    fallback?: {
      fallbackName?: string;
      fallbackSchedule?: WeekSchedule;
      fallbackDepartment?: string;
    },
  ) {
    hydratedRef.current = true;
    rememberRev(rev);
    saveSyncBase(s);
    markDirty(false);
    applyRemoteState({
      ...s,
      name: s.name ?? fallback?.fallbackName ?? "",
      department: s.department ?? fallback?.fallbackDepartment,
      schedule: s.schedule ?? fallback?.fallbackSchedule ?? DEFAULT_SCHEDULE,
    });
    setSyncedAt(Date.now());
    clearSyncFailure();
    setSyncStatus("ok");
  }

  // Excel import / undo (ImportModal): the patch sets every field it carries.
  function handleImportApply(patch: ImportPatch) {
    setSessions(patch.sessions);
    setAbsences(patch.absences);
    setExpenses(patch.expenses);
    setConfirmedDays(patch.confirmedDays);
    setTrackingStartDate(patch.trackingStartDate);
    setFlexBaseMinutes(patch.flexBaseMinutes);
    setFlexBaseDate(patch.flexBaseDate);
    setVacation(patch.vacation);
    if (patch.travel) setTravel(patch.travel);
  }

  // Excel export of a report period (SheetJS loads on demand).
  async function downloadReportXlsx(start: string, end: string) {
    const { buildReportWorkbook, exportFilename, downloadBytes, XLSX_MIME } =
      await import("../lib/excel/export");
    const { buildTravelExport } = await import("../lib/excel/travelExport");
    const travelExport = buildTravelExport(
      travel,
      travelRules,
      (d) => getEffectiveDayConfig(d, schedules, scheduleExceptions),
      start,
      end,
    );
    const bytes = await buildReportWorkbook(
      {
        name,
        department,
        sessions,
        absences,
        expenses,
        schedules,
        scheduleExceptions,
        reportingMode: resolvedMode,
        trackingStartDate,
        autoLunchThresholdMin,
        minBreak,
        friskvardMinPerWeek,
        confirmedDays,
        lockedMonths,
        dayAdjustments,
        flexBaseMinutes,
        flexBaseDate,
      },
      start,
      end,
      travelExport,
    );
    downloadBytes(bytes, exportFilename(start, end), XLSX_MIME);
  }

  function handleSettingsSave(result: { name: string; department?: string }) {
    setName(result.name);
    setDepartment(result.department);
    setSettingsModal(false);
  }

  function handleSyncToken(token: string, username: string) {
    // Logging in again to the same account keeps the merge base; another account must not.
    if (localStorage.getItem(SYNC_USERNAME_KEY) !== username) saveSyncBase(null);
    localStorage.setItem(SYNC_TOKEN_KEY, token);
    localStorage.setItem(SYNC_USERNAME_KEY, username);
    // Fresh account: this device's data is the seed, so it is by definition unpushed.
    hydratedRef.current = false;
    rememberRev(0);
    markDirty(true);
    setSyncToken(token);
    setSyncModal(false);
  }

  function handleSyncRestore(token: string, state: SyncState, username: string, rev: number) {
    localStorage.setItem(SYNC_TOKEN_KEY, token);
    localStorage.setItem(SYNC_USERNAME_KEY, username);
    setSyncToken(token);
    adoptRestoredState(state, rev, {
      fallbackName: name,
      fallbackSchedule: legacyScheduleOf(schedules, ymdLocal(new Date())),
      fallbackDepartment: department,
    });
    setSyncModal(false);
    showToast("Data hämtad från molnet.");
  }

  /** Stop syncing on this device. The account and its data stay on the server. */
  function handleDisconnectSync(opts: { quiet?: boolean } = {}) {
    if (syncTimer.current) clearTimeout(syncTimer.current);
    localStorage.removeItem(SYNC_TOKEN_KEY);
    localStorage.removeItem(SYNC_USERNAME_KEY);
    localStorage.removeItem(SYNC_PHONE_KEY);
    localStorage.removeItem(SYNC_REV_KEY);
    localStorage.removeItem(SYNC_DIRTY_KEY);
    saveSyncBase(null);
    // The device key goes with the token: "Koppla från här" must not leave a usable key behind.
    void syncForgetDeviceKey();
    hydratedRef.current = false;
    syncRevRef.current = 0;
    dirtyRef.current = false;
    setSyncToken(null);
    setSyncStatus("idle");
    clearSyncFailure();
    setSyncedAt(null);
    if (!opts.quiet) showToast("Synk avstängd här. Kontot finns kvar — logga in igen när du vill.");
  }

  /** Destructive: removes the account and every synced copy from the server. */
  async function handleDeleteSyncAccount() {
    const token = syncTokenRef.current;
    if (!token) return;
    try {
      await syncDeleteAccount(token);
    } catch {
      /* ignore */
    }
    handleDisconnectSync();
    showToast("Synk-kontot raderat. Dina data finns kvar på den här enheten.");
  }

  const monthStartStr = `${todayDate.slice(0, 7)}-01`;
  const weekStartStr = ymdLocal(getWeekMonday(new Date()));
  // Flex = a fold over evaluateDay (src/lib/days.ts). Today counts once it is settled.
  // Everything the views show about a day is derived from this one context.
  const travelEnabled = travelRules.enabled ?? (travel.length > 0 || tripPresets.length > 0);
  const flexCtx: DayContext = {
    sessions,
    absences,
    schedule: schedules,
    exceptions: scheduleExceptions,
    reportingMode: resolvedMode,
    trackingStartDate,
    today: todayDate,
    now: now(),
    autoLunchThresholdMin,
    minBreak: minBreak ?? undefined,
    friskvardMinPerWeek,
    confirmedDays,
    lockedMonths,
    dayAdjustments,
    flexBaseDate,
    flexAdjustments,
    // Restid: fills evaluateDay's `travel` field. Does not touch flexDelta (see travel.ts).
    travelFor: travelEnabled ? makeTravelFor(travel, travelRules) : undefined,
  };
  const flexAll = computeFlex(flexCtx);
  const flexTotal = flexBaseMinutes + flexAll.minutes;
  const flexMonth = computeFlex(flexCtx, { from: monthStartStr, to: todayDate }).minutes;
  const flexWeek = computeFlex(flexCtx, { from: weekStartStr, to: todayDate }).minutes;
  // "· N ej bekräftade" next to the balance.
  const flexAttention =
    flexAll.unconfirmedDays.length > 0
      ? `${flexAll.unconfirmedDays.length} ej ${flexAll.unconfirmedDays.length === 1 ? "bekräftad" : "bekräftade"}`
      : null;

  // Today's evaluation drives "Netto arbetstid", the status chip and the "Idag" figure —
  // liveDayDelta never shows −norm for a day nothing has been worked on yet.
  const todayEval = evaluateDay(todayDate, flexCtx);
  const todayDelta = liveDayDelta(todayEval);

  const liveMs = activeSession ? now() - activeSession.checkIn : 0;

  // Leave-time predictor — only on active workdays with an ongoing session.
  const todayWorkedRaw = todaySessions.reduce(
    (sum, s) => sum + ((s.checkOut ?? now()) - s.checkIn) / 60000,
    0,
  );
  const leave =
    isIn && todayCfg.active && ymdLocal(new Date(activeSession.checkIn)) === todayDate
      ? punchLeaveEstimate({
          cfg: todayCfg,
          workedRawMin: todayWorkedRaw,
          sessionCount: todaySessions.length,
          nowMs: now(),
        })
      : null;

  // A session that has run past the late-punchout threshold (forgotten check-out
  // territory). Surfaces a reassuring "choose the end time" helper on the clock so
  // a scary-looking 29 h timer doesn't stop the user from punching out.
  const isLongSession = isIn && !!activeSession && liveMs > lateThresholdMs(todayCfg);
  // The scheduled end-of-day for the day the active session started — offered as a
  // one-tap "check out at scheduled time" option in the late-punchout sheet.
  let lateScheduledEndMs: number | undefined;
  if (activeSession) {
    const ciDate = ymdLocal(new Date(activeSession.checkIn));
    const ciCfg = getEffectiveDayConfig(ciDate, schedules, scheduleExceptions);
    if (ciCfg.active) {
      const ms = new Date(`${ciDate}T${ciCfg.endTime}`).getTime();
      if (ms > activeSession.checkIn && ms <= now()) lateScheduledEndMs = ms;
    }
  }

  const attend = buildAttend({
    ctx: flexCtx,
    expenses,
    cfgFor: (d) => getEffectiveDayConfig(d, schedules, scheduleExceptions),
    today: todayDate,
    now: now(),
    flexAll,
  });

  // Schedule prompt: nudge to check out after the scheduled end. Dismissible per day; re-evaluated by
  // the 10 s tick.
  const nowHM = new Date().toTimeString().slice(0, 5);
  // Sync failure banner: only when sync is actually set up, and only until the
  // user dismisses *this* failure (a newer one shows it again).
  const showSyncErrorBanner =
    !demo &&
    !!syncToken &&
    syncStatus === "error" &&
    !!syncFailure &&
    bannerHiddenFor !== syncFailure.at;
  const syncErrorInfo = explainSyncError(syncFailure);

  const showEndBanner =
    isIn &&
    todayCfg.active &&
    nowHM >= todayCfg.endTime &&
    !bannerDismissed.includes(`${todayDate}:end`);

  // ── Wave 3 integration slots ────────────────────────────────
  // Each later PR plugs in with one line here. They render nothing until filled.
  //   moreSlots.excelImport = <MoreRow … />            (PR 6, Mer → "Importera från Excel")
  //   moreSlots.vacation    = <MoreRow … />            (PR 7, Mer → "Semester")
  //   moreSlots.travelRules = <MoreRow … />            (PR 8, Mer → "Restidsregler")
  //   reportSlots.excelExport = (p) => <… period={p} /> (PR 6, Rapport → "Exportera Excel")
  //   reportSlots.vacation    = (p) => <… />            (PR 7, "Semester: 17 av 25 dagar kvar")
  //   reportSlots.travel      = (p) => <… />            (PR 8, "Restid" row)
  //   adjustTravelSlot        = <TravelTimeEditor date={adjustDate} />  (PR 8, in "Justera dag")
  const vacationState = { absences, schedules, scheduleExceptions, vacation };
  const moreSlots: MoreSlots = {
    friskvard: (
      <MoreRow
        icon={<Ico name="run" />}
        title="Friskvård"
        subtitle={
          friskvardMinPerWeek ? `${fmtDuration(friskvardMinPerWeek)} per vecka` : "Inte inställd"
        }
        onClick={() => setFriskvardSheet(true)}
      />
    ),
    excelImport: (
      <MoreRow
        icon={<Ico name="download" />}
        title="Importera från Excel"
        subtitle="Hämta mallen och läs in din historik"
        onClick={() =>
          demo
            ? showToast("Import är avstängd i demoläget – dina riktiga data rörs inte.")
            : setImportModal(true)
        }
      />
    ),
    vacation: (
      <MoreRow
        icon={<Ico name="plane" />}
        title="Semester"
        subtitle={vacationLine(vacationBalance(vacationState, todayDate))}
        onClick={() => setVacationSheet(true)}
      />
    ),
    travelRules: (
      <TravelRulesRow rules={travelRules} enabled={travelEnabled} onChange={setTravelRules} />
    ),
    presets: (
      <PresetsRow
        trips={tripPresets}
        expenses={expensePresets}
        onTrips={setTripPresets}
        onExpenses={setExpensePresets}
      />
    ),
  };
  const reportSlots: ReportSlots = {
    travel: (p) =>
      travelEnabled && p.report.totals.travel.totalMin > 0 ? (
        <TravelReportRow travel={p.report.totals.travel} />
      ) : null,
    excelExport: (p) => (
      <button
        type="button"
        onClick={() => void downloadReportXlsx(p.start, p.end)}
        className="pc-press w-full py-4 rounded-[14px] bg-pc-surface border border-pc-line text-pc-ink font-bold text-[15px]"
      >
        Exportera Excel
      </button>
    ),
    vacation: (
      <VacationCard compact state={vacationState} today={todayDate} onChange={setVacation} />
    ),
  };
  const adjustTravelSlot: ReactNode =
    adjustDate && travelEnabled ? (
      <TravelTimeEditor
        date={adjustDate}
        travel={travel}
        dayConfig={getEffectiveDayConfig(adjustDate, schedules, scheduleExceptions)}
        rules={travelRules}
        onChange={setTravel}
        presets={tripPresets}
        onSavePreset={(p) => setTripPresets((prev) => upsertPreset(prev, p))}
        onAddExpense={(e) => setExpenses((prev) => [...prev, e])}
        onRemoveExpense={handleDeleteExpense}
      />
    ) : null;

  const banners = (
    <>
      {confirmAction && (
        <ScheduleBanner
          icon="info"
          text={`Idag är du ledig enligt schemat. Vill du checka in ändå (via ${SOURCE_META[confirmAction.source].label})?`}
          primary={{
            label: "Checka in",
            onClick: () => {
              const a = confirmAction;
              setConfirmAction(null);
              executeAction(a, true);
            },
          }}
          onDismiss={() => setConfirmAction(null)}
        />
      )}
      {!confirmAction && showEndBanner && (
        <ScheduleBanner
          icon="flag"
          text={`Din arbetsdag slutade ${todayCfg.endTime}. Dags att checka ut?`}
          primary={{ label: "Checka ut", onClick: handlePunch }}
          onDismiss={() => dismissBanner("end")}
        />
      )}
    </>
  );

  const NAV: { key: View; label: string; icon: ReactNode }[] = [
    { key: "today", label: "Idag", icon: <NavIcon name="today" /> },
    { key: "calendar", label: "Kalender", icon: <NavIcon name="calendar" /> },
    { key: "report", label: "Rapport", icon: <NavIcon name="report" /> },
    { key: "more", label: "Mer", icon: <NavIcon name="more" /> },
  ];

  const lockedToday = isLocked(todayDate);
  const dayBlock = (d: string): DayBlock =>
    isLocked(d) ? "locked" : dayAdjustments[d] ? "adjusted" : null;

  // ── Onboarding gate ─────────────────────────────────────────
  if (!onboardingDone) {
    return <Onboarding onComplete={handleOnboardingComplete} />;
  }

  return (
    <div className="fixed inset-0 bg-pc-bg font-display text-pc-ink antialiased">
      <style>{`
        .pc-fade { animation: pcFade 0.35s cubic-bezier(0.16,1,0.3,1); }
        @keyframes pcFade { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
        .pc-pop { animation: pcPop 0.4s cubic-bezier(0.34,1.56,0.64,1); }
        @keyframes pcPop { 0% { transform: scale(0.85); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }
        .pc-pulse-ring::before {
          content: ''; position: absolute; inset: -8px; border-radius: 50%;
          border: 2px solid var(--pc-orange); opacity: 0.6;
          animation: pcRing 2s ease-out infinite;
        }
        @keyframes pcRing { 0% { transform: scale(0.95); opacity: 0.6; } 100% { transform: scale(1.25); opacity: 0; } }
        .pc-press:active { transform: scale(0.96); }
        .pc-press { transition: transform 0.15s, box-shadow 0.2s; }
        .pc-sheet { animation: pcSheet 0.32s cubic-bezier(0.32,0.72,0,1); }
        @keyframes pcSheet { from { transform: translateY(100%); } to { transform: translateY(0); } }
        .pc-overlay { animation: pcOverlay 0.25s ease; }
        @keyframes pcOverlay { from { opacity: 0; } to { opacity: 1; } }
        .pc-input {
          width: 100%; max-width: 100%; box-sizing: border-box;
          padding: 14px 16px; border-radius: 16px;
          border: 1px solid var(--pc-line); font-size: 16px; outline: none;
          margin-bottom: 16px; background: var(--pc-apricot); font-weight: 600; color: var(--pc-ink);
          -webkit-appearance: none; appearance: none;
        }
        .pc-input:focus { border-color: var(--pc-orange); background: var(--pc-surface); }
        .hide-scroll { scrollbar-width: none; }
        .hide-scroll::-webkit-scrollbar { display: none; }
      `}</style>

      {/* Phone: one 480px column with the bottom nav. Desktop (md+): a left
          sidebar nav and content centred in a wider column (Bytefest layout). */}
      <div className="h-full flex">
        <aside className="hidden md:flex shrink-0 w-56 lg:w-64 h-full flex-col border-r border-pc-line bg-pc-surface px-3 pt-6 pb-4">
          <div className="flex items-center gap-3 px-2 mb-8">
            <div className="w-10 h-10 shrink-0 rounded-2xl bg-pc-orange flex items-center justify-center">
              <ClockGlyph />
            </div>
            <div className="min-w-0">
              <div className="text-[16px] font-extrabold leading-tight text-pc-ink">{APP_NAME}</div>
              <div className="text-[11px] font-semibold text-pc-muted truncate">
                Arbetstid och avvikelser
              </div>
            </div>
          </div>
          <nav className="flex flex-col gap-1" aria-label="Huvudmeny">
            {NAV.map((n) => (
              <SideNavItem
                key={n.key}
                active={activeNav === n.key}
                onClick={() => goTo(n.key)}
                label={n.label}
                icon={n.icon}
              />
            ))}
          </nav>
          <div className="mt-auto px-3 text-[11px] font-semibold text-pc-muted">
            {APP_NAME} v{__APP_VERSION__}
          </div>
        </aside>

        <div className="mx-auto w-full max-w-[480px] md:max-w-none md:mx-0 flex-1 min-w-0 h-full flex flex-col">
          <div className="shrink-0 h-[env(safe-area-inset-top,0px)]" />

          {demo && <DemoBanner onExit={exitDemo} />}

          {/* Header */}
          <header className="shrink-0 px-5 md:px-0 pt-6 pb-4 flex items-center justify-between gap-3 w-full md:w-[calc(100%-4rem)] md:max-w-3xl lg:max-w-5xl md:mx-auto">
            <div className="flex items-center gap-3 min-w-0">
              <div className="md:hidden w-10 h-10 shrink-0 rounded-2xl bg-pc-orange flex items-center justify-center">
                <ClockGlyph />
              </div>
              <div className="min-w-0">
                <div className="text-[12px] font-semibold text-pc-muted truncate">
                  Tidrapport{department ? ` · ${department}` : ""}
                </div>
                <div className="text-[17px] font-bold leading-tight text-pc-ink truncate">
                  {name || "—"}
                </div>
              </div>
            </div>
            <div className="shrink-0 flex items-center gap-2">
              {syncToken && !demo ? (
                // Doubles as "Hämta nu": a PWA has no pull-to-refresh, so this is the quick
                // manual way to sync when web and phone differ.
                <button
                  type="button"
                  onClick={() => void pullNow({ manual: true })}
                  disabled={syncStatus === "pulling" || syncStatus === "syncing"}
                  aria-label="Synka nu"
                  className="shrink-0 flex items-center gap-1.5 bg-pc-orange/10 text-pc-orange-deep px-3 py-1.5 rounded-full active:scale-95 transition-transform disabled:opacity-70"
                >
                  <span
                    className={`w-2 h-2 rounded-full bg-pc-orange ${
                      isIn || syncStatus === "pulling" || syncStatus === "syncing"
                        ? "animate-pulse"
                        : ""
                    }`}
                  />
                  <span className="text-[12px] font-bold">
                    {syncStatus === "pulling" || syncStatus === "syncing"
                      ? "SYNKAR…"
                      : isIn
                        ? "LIVE"
                        : "SYNKA"}
                  </span>
                </button>
              ) : (
                isIn && (
                  <div className="shrink-0 flex items-center gap-1.5 bg-pc-orange/10 text-pc-orange-deep px-3 py-1.5 rounded-full">
                    <span className="w-2 h-2 rounded-full bg-pc-orange animate-pulse" />
                    <span className="text-[12px] font-bold">LIVE</span>
                  </div>
                )
              )}
              <ThemeToggle />
            </div>
          </header>

          {showSyncErrorBanner && (
            <div className="shrink-0 px-5 md:px-0 pb-3 w-full md:w-[calc(100%-4rem)] md:max-w-3xl lg:max-w-5xl md:mx-auto">
              <SyncErrorBanner
                headline={syncErrorInfo.headline}
                detail={
                  (syncErrorInfo.networkBlocked
                    ? "Din tid sparas på enheten, men den når inte molnet."
                    : syncErrorInfo.recreate
                      ? "Din tid finns kvar på enheten. Aktivera synk igen för att ladda upp den."
                      : "Din tid sparas på enheten, men synken till molnet misslyckas.") +
                  (debugMode && syncFailure
                    ? ` [${syncFailure.status === 0 ? "ingen kontakt" : "HTTP " + syncFailure.status} ${syncFailure.method} ${syncFailure.path}]`
                    : "")
                }
                onReadMore={() => {
                  setSyncHelpOpen(true);
                  setSettingsModal(true);
                }}
                onDismiss={() => setBannerHiddenFor(syncFailure?.at ?? Date.now())}
              />
            </div>
          )}

          <main ref={mainRef} className="flex-1 min-h-0 overflow-y-auto px-5 md:px-8">
            <div className="w-full md:max-w-3xl lg:max-w-5xl mx-auto">
              {shownView === "today" && (
                <Today
                  today={todayDate}
                  evaluation={todayEval}
                  cfg={todayCfg}
                  sessions={todaySessions}
                  absences={getAbsencesForDate(absences, todayDate)}
                  adjustment={dayAdjustments[todayDate]}
                  confirmed={confirmedDays[todayDate] === true}
                  locked={lockedToday}
                  lockedMonth={lockedToday ? todayDate.slice(0, 7) : undefined}
                  scheduleLeave={scheduledLeaveTime(todayCfg, dayAdjustments[todayDate])}
                  flex={{
                    total: flexTotal,
                    week: flexWeek,
                    month: flexMonth,
                    today: todayDelta,
                    attention: flexAttention,
                  }}
                  attend={attend}
                  actions={actions}
                  banners={banners}
                  activeSession={activeSession}
                  liveMs={liveMs}
                  leave={leave}
                  isLongSession={isLongSession}
                  onCheckIn={() => requestCheckIn()}
                  onCheckOut={handleCheckOut}
                  onFixLongSession={() => setLatePunchoutOpen(true)}
                  onOpenFlex={() => setFlexBreakdownOpen(true)}
                  travelEnabled={travelEnabled}
                  onAddExpense={() => {
                    setFocusExpenses(true);
                    setView("report");
                    setExpenseModal(true);
                  }}
                  onShowReceipts={() => {
                    setFocusExpenses(true);
                    setView("report");
                  }}
                />
              )}

              {shownView === "today" && calendarUnderToday && (
                <section
                  ref={calRef}
                  id="kalender"
                  aria-label="Kalender"
                  className="scroll-mt-2 mt-8 pt-6 border-t border-pc-line"
                >
                  <Calendar
                    key={calendarOpen?.n ?? 0}
                    ctx={flexCtx}
                    actions={actions}
                    initialMonth={calendarOpen?.month}
                    initialSelect={!!calendarOpen}
                  />
                </section>
              )}

              {shownView === "calendar" && (
                <Calendar
                  key={calendarOpen?.n ?? 0}
                  ctx={flexCtx}
                  actions={actions}
                  initialMonth={calendarOpen?.month}
                  initialSelect={!!calendarOpen}
                />
              )}

              {view === "report" && (
                <Report
                  ctx={flexCtx}
                  expenses={expenses}
                  travel={travel}
                  name={name}
                  slots={reportSlots}
                  focusExpenses={focusExpenses}
                  onAddExpense={() => setExpenseModal(true)}
                  onDeleteExpense={handleDeleteExpense}
                />
              )}

              {view === "more" && (
                <More
                  name={name}
                  department={department}
                  syncToken={syncToken}
                  syncStatus={syncStatus}
                  syncedAt={syncedAt}
                  syncDirty={dirtyRef.current}
                  slots={moreSlots}
                  onOpenProfile={() => setSettingsModal(true)}
                  onOpenSchedule={() => setScheduleModal(true)}
                  demo={demo}
                  onSetupSync={() => !demo && setSyncModal(true)}
                  onOpenSyncAccount={() => setSettingsModal(true)}
                  onPullNow={() => {
                    void pullNow({ manual: true });
                  }}
                  onOpenAutomation={() => setAutomationModal(true)}
                  breakRule={minBreak}
                  onSetBreakRule={setMinBreak}
                />
              )}
              <div className="h-4" />
            </div>
          </main>

          {/* Bottom nav (phone only; the sidebar takes over from md) */}
          <nav
            className="md:hidden shrink-0 w-full bg-pc-surface/85 backdrop-blur-xl border-t border-pc-line px-2"
            style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 6px)" }}
          >
            <div className="grid grid-cols-4 gap-1 pt-2">
              {NAV.map((n) => (
                <NavItem
                  key={n.key}
                  active={activeNav === n.key}
                  onClick={() => goTo(n.key)}
                  label={n.label}
                  icon={n.icon}
                />
              ))}
            </div>
          </nav>
        </div>
      </div>

      {shortWarn && activeSession && (
        <ShortSessionWarning
          elapsed={now() - activeSession.checkIn}
          onStop={doDiscardShort}
          onCancel={() => setShortWarn(false)}
        />
      )}

      {addModal && (
        <SessionModal
          schedule={schedules}
          existingSessions={sessions}
          dayBlock={dayBlock}
          onClose={() => setAddModal(false)}
          onSave={(s) => {
            addSessions([s]);
            setAddModal(false);
          }}
          onSaveMany={(list) => {
            addSessions(list);
            setAddModal(false);
          }}
        />
      )}

      {addForDate && (
        <SessionModal
          schedule={schedules}
          defaultDate={addForDate}
          existingSessions={sessions}
          dayBlock={dayBlock}
          onClose={() => setAddForDate(null)}
          onSave={(s) => {
            addSessions([s]);
            setAddForDate(null);
          }}
          onSaveMany={(list) => {
            addSessions(list);
            setAddForDate(null);
          }}
        />
      )}

      {editSession && (
        <SessionModal
          schedule={schedules}
          session={editSession}
          existingSessions={sessions}
          dayBlock={dayBlock}
          onClose={() => setEditSession(null)}
          onSave={handleSaveEdit}
        />
      )}

      <Sheet
        open={friskvardSheet}
        onClose={() => setFriskvardSheet(false)}
        title="Friskvård"
        subtitle="Täcker tid som saknas mot schemat. Ger aldrig plusflex."
      >
        <label className="block text-[13px] font-bold mb-2" htmlFor="friskvard">
          Tid per vecka
        </label>
        <select
          id="friskvard"
          className="pc-input"
          value={friskvardMinPerWeek ?? 0}
          onChange={(e) => setFriskvardMinPerWeek(Number(e.target.value) || undefined)}
        >
          <option value={0}>Ingen</option>
          {[30, 60, 90, 120, 180].map((m) => (
            <option key={m} value={m}>
              {fmtDuration(m)}
            </option>
          ))}
        </select>
      </Sheet>

      <Sheet open={vacationSheet} onClose={() => setVacationSheet(false)} title="Semester">
        <VacationCard bare state={vacationState} today={todayDate} onChange={setVacation} />
      </Sheet>

      <AbsenceModal
        open={absenceModal || absenceForDate !== null}
        initialDate={absenceForDate ?? undefined}
        schedule={schedules}
        vacationState={vacationState}
        onClose={() => {
          setAbsenceModal(false);
          setAbsenceForDate(null);
        }}
        onSave={handleSaveAbsence}
      />

      <ExpenseModal
        open={expenseModal}
        onClose={() => setExpenseModal(false)}
        onSave={handleSaveExpense}
        presets={expensePresets}
      />

      <AdjustDaySheet
        open={adjustDate !== null}
        date={adjustDate ?? todayDate}
        cfg={getEffectiveDayConfig(adjustDate ?? todayDate, schedules, scheduleExceptions)}
        current={adjustDate ? dayAdjustments[adjustDate] : undefined}
        hasSessions={adjustDate ? sessionsOn(sessions, adjustDate).length > 0 : false}
        punched={adjustDate ? punchedDay(sessionsOn(sessions, adjustDate)) : null}
        preview={(adj) =>
          evaluateDay(
            adj.date,
            { ...flexCtx, dayAdjustments: { ...dayAdjustments, [adj.date]: adj } },
            { explain: false },
          )
        }
        onSave={handleSaveAdjustment}
        onRemove={() => adjustDate && actions.removeAdjustment(adjustDate)}
        onClose={() => setAdjustDate(null)}
        travelSlot={adjustTravelSlot}
      />

      <ScheduleEditorModal
        open={scheduleModal}
        schedules={schedules}
        onClose={() => setScheduleModal(false)}
        onSave={(next) => {
          setSchedules(next);
          setScheduleModal(false);
        }}
      />

      <SettingsModal
        open={settingsModal}
        initialName={name}
        initialDepartment={department}
        syncToken={syncToken}
        syncStatus={syncStatus}
        syncedAt={syncedAt}
        syncFailure={syncFailure}
        syncErrorLog={syncErrorLog}
        openSyncHelp={syncHelpOpen}
        dirty={dirtyRef.current}
        demo={demo}
        onClose={() => {
          setSettingsModal(false);
          setSyncHelpOpen(false);
        }}
        onSave={handleSettingsSave}
        onSetupSync={() => {
          setSettingsModal(false);
          if (!demo) setSyncModal(true);
        }}
        onPullNow={() => {
          void pullNow({ manual: true });
        }}
        onDisconnectSync={() => handleDisconnectSync()}
        onRecreateSync={() => {
          // The account is gone from the server (404). Drop the dead session — local data
          // stays in punchclock_v2 — and set sync up again; the new account is seeded from
          // this device.
          handleDisconnectSync({ quiet: true });
          setSettingsModal(false);
          setSyncHelpOpen(false);
          if (!demo) setSyncModal(true);
        }}
        syncRev={syncRevRef.current || null}
        onDeleteSyncAccount={handleDeleteSyncAccount}
        onOpenAutomation={() => {
          setSettingsModal(false);
          setAutomationModal(true);
        }}
      />

      {importModal && (
        <Suspense fallback={null}>
          <ImportModal
            open
            onClose={() => setImportModal(false)}
            state={{
              sessions,
              absences,
              expenses,
              confirmedDays,
              lockedMonths,
              trackingStartDate,
              flexBaseMinutes,
              flexBaseDate,
              vacation,
              travel,
            }}
            hasTravelSupport
            onApply={handleImportApply}
          />
        </Suspense>
      )}

      {/* Demo never mounts the sync UI (RecoveryKeySheet would open the IndexedDB key store). */}
      {!demo && (
        <SyncModal
          open={syncModal}
          onClose={() => setSyncModal(false)}
          onToken={handleSyncToken}
          onRestore={handleSyncRestore}
        />
      )}

      <FlexBreakdownModal
        open={flexBreakdownOpen}
        onClose={() => setFlexBreakdownOpen(false)}
        trackingStartDate={trackingStartDate}
        weeks={computeWeeklyFlex(flexCtx, 12)}
        total={flexTotal}
        today={todayDate}
        adjustments={flexAdjustments}
        isLocked={isLocked}
        onAddAdjustment={addFlexAdjustment}
        onDeleteAdjustment={deleteFlexAdjustment}
      />

      {startPrompt && (
        <StartTimeModal
          check={startPrompt.check}
          nowMs={now()}
          onCancel={() => setStartPrompt(null)}
          onChoose={handleStartChoice}
        />
      )}

      {whenStartedOpen && (
        <WhenStartedModal
          date={todayDate}
          scheduledStart={todayCfg.active ? todayCfg.startTime : null}
          nowMs={now()}
          onCancel={() => setWhenStartedOpen(false)}
          onChoose={handleWhenStarted}
        />
      )}

      {latePunchoutOpen && activeSession && (
        <LatePunchoutModal
          activeSession={activeSession}
          todaysTargetMin={todayCfg.active ? netDayMin(todayCfg) + todayCfg.lunchMinutes : 0}
          scheduledEndMs={lateScheduledEndMs}
          onCancel={() => setLatePunchoutOpen(false)}
          onSave={handleLatePunchoutSave}
        />
      )}

      <AutomationModal open={automationModal} onClose={() => setAutomationModal(false)} />

      {exceptionModal && (
        <DayExceptionModal
          dateStr={exceptionModal}
          schedule={schedules}
          current={scheduleExceptions[exceptionModal] ?? null}
          onClose={() => setExceptionModal(null)}
          onSave={(exc) => handleSaveException(exceptionModal, exc)}
        />
      )}

      <ConfirmSheet
        open={confirmSheet !== null}
        title={
          confirmSheet?.kind === "unlock"
            ? `Lås upp ${confirmSheet.month ? monthTitle(confirmSheet.month).toLowerCase() : ""}?`
            : `Bekräfta ${confirmSheet?.month ? monthTitle(confirmSheet.month).split(" ")[0].toLowerCase() : ""}?`
        }
        text={
          confirmSheet?.kind === "unlock"
            ? "Du kan ändra dagarna i månaden igen. Dagar du bekräftat förblir bekräftade, och upplåsningen sparas i loggen."
            : "Alla dagar hittills är genomgångna. Månaden låses och du kan inte ändra dagarna förrän du låser upp den igen. Dagar som återstår i månaden räknas enligt schema."
        }
        confirmLabel={confirmSheet?.kind === "unlock" ? "Lås upp" : "Bekräfta och lås"}
        danger={confirmSheet?.kind === "unlock"}
        onCancel={() => setConfirmSheet(null)}
        onConfirm={() => {
          if (!confirmSheet) return;
          if (confirmSheet.kind === "unlock") runUnlockMonth(confirmSheet.month);
          else runConfirmMonth(confirmSheet.month);
        }}
      />

      {toast && (
        <div
          className="fixed left-1/2 md:left-[calc(50%+7rem)] lg:left-[calc(50%+8rem)] -translate-x-1/2 z-[60] pointer-events-none pc-pop max-w-[calc(100vw-32px)]"
          style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 84px)" }}
        >
          <div className="bg-pc-solid text-white text-[13px] font-bold px-4 py-3 rounded-2xl shadow-[0_8px_28px_rgba(45,23,23,0.4)] text-center">
            {toast}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Demo banner ───────────────────────────────────────────────
// Always on screen in demo (above the header, outside the scrolling area).
function DemoBanner({ onExit }: { onExit: () => void }) {
  return (
    <div
      role="status"
      className="shrink-0 flex items-center gap-3 px-5 py-2 bg-pc-solid text-white"
    >
      <span className="flex-1 min-w-0 text-[12px] font-bold truncate">Demoläge – inget sparas</span>
      <button
        onClick={onExit}
        className="pc-press shrink-0 px-3 py-1 rounded-full bg-pc-surface text-pc-ink text-[12px] font-extrabold"
      >
        Avsluta demo
      </button>
    </div>
  );
}

// ─── Sync failure banner ───────────────────────────────────────
// Red, unmissable, and on every tab: a sync that silently stopped working is the
// one failure the user cannot discover on their own.
function SyncErrorBanner({
  headline,
  detail,
  onReadMore,
  onDismiss,
}: {
  headline: string;
  detail: string;
  onReadMore: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-[14px] px-4 py-3 pc-pop"
      style={{
        background: "var(--pc-danger-bg)",
        border: "1.5px solid var(--pc-danger-line)",
        boxShadow: "none",
      }}
    >
      <div className="flex items-start gap-3">
        <span className="text-[18px] leading-none mt-0.5 shrink-0 text-red-600">
          <Ico name="alert" />
        </span>
        <div className="flex-1 min-w-0">
          <div
            className="text-[13px] font-extrabold leading-tight"
            style={{ color: "var(--pc-danger)" }}
          >
            {headline}
          </div>
          <div
            className="text-[12px] leading-snug mt-0.5"
            style={{ color: "var(--pc-danger-ink)" }}
          >
            {detail}
          </div>
          <button
            onClick={onReadMore}
            className="mt-2 text-[12px] font-extrabold underline"
            style={{ color: "var(--pc-danger)" }}
          >
            Läs mer och åtgärda →
          </button>
        </div>
        <button
          onClick={onDismiss}
          className="shrink-0 w-6 h-6 flex items-center justify-center rounded-lg"
          style={{ color: "var(--pc-danger)" }}
          aria-label="Dölj"
        >
          <svg
            viewBox="0 0 24 24"
            className="w-4 h-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          >
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}

// ─── Short Session Warning ─────────────────────────────────────
function ShortSessionWarning({
  elapsed,
  onStop,
  onCancel,
}: {
  elapsed: number;
  onStop: () => void;
  onCancel: () => void;
}) {
  const secs = Math.floor(elapsed / 1000);
  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-6 pc-overlay"
      style={{ background: "var(--pc-overlay)" }}
      onClick={onCancel}
    >
      <div
        className="pc-sheet bg-pc-surface w-full max-w-[480px] md:max-w-[560px] rounded-t-[24px] md:rounded-[24px] px-6 pt-6"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 28px)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-pc-line rounded-full mx-auto md:hidden mb-5" />
        <div className="w-14 h-14 rounded-2xl bg-amber-100 flex items-center justify-center mb-4 mx-auto">
          <svg
            viewBox="0 0 24 24"
            className="w-7 h-7 text-amber-600"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
        </div>
        <div className="text-center mb-2">
          <div className="font-extrabold text-[20px] tracking-tight mb-2">
            Ingen tid registreras
          </div>
          <div className="text-[14px] text-pc-muted leading-relaxed">
            Du har bara stämplat in i <span className="font-bold text-pc-ink">{secs} sekunder</span>
            . Pass kortare än 1 minut sparas inte.
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 mt-6">
          <button
            onClick={onCancel}
            className="pc-press py-4 rounded-[16px] bg-pc-bg border border-pc-line font-bold text-[15px] text-pc-ink"
          >
            Avbryt
          </button>
          <button
            onClick={onStop}
            className="pc-press py-4 rounded-[16px] bg-pc-orange text-white font-bold text-[15px]"
          >
            Stoppa klockan
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Nav Item ─────────────────────────────────────────────────
function ClockGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-5 h-5 text-white"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function SideNavItem({
  active,
  onClick,
  label,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-[14px] font-bold transition-colors ${
        active
          ? "bg-pc-peach text-pc-orange-deep"
          : "text-pc-muted hover:bg-pc-apricot hover:text-pc-ink"
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function NavItem({
  active,
  onClick,
  label,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center gap-0.5 py-1.5 rounded-xl transition-colors ${active ? "text-pc-orange" : "text-pc-muted"}`}
    >
      {icon}
      <span className="text-[10px] font-bold tracking-wide">{label}</span>
    </button>
  );
}
