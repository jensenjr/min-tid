# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

> **Current version: 1.14.1.** Exposed to the UI via `__APP_VERSION__` (set by Vite from the root `package.json`) and shown in Mer → Om appen and at the bottom of the settings modal. Bump versions in both `package.json` and `server/package.json` together.

## Commands

```bash
# Frontend
npm run dev          # Vite dev server on port 5000 (host 0.0.0.0)
npm run build        # Production build → dist/
npm run lint         # ESLint
npm test             # Vitest (runs with TZ=Europe/Stockholm)
npm run format       # Prettier

# Backend (run in a second terminal alongside npm run dev)
npm run server:install   # First-time only: installs server/node_modules
npm run server:dev       # node --watch server/index.js  (port 3001)
```

Tests live in `src/lib/__tests__/` (Vitest, `vitest.config.ts` pins `TZ=Europe/Stockholm`). Definition of done: `npm ci && npm run lint && npm run build && npm test`. `npm run build` also surfaces TypeScript errors at transform time.

> **Note:** `vite` is not on PATH; always invoke via `npm run` or `node_modules/.bin/vite` directly.

## Architecture

The app is an offline-first client-side SPA plus an optional sync backend (`server/`, Express). The backend only ever stores end-to-end encrypted ciphertext; the app works fully without it.

All local state lives in `localStorage` under the key `punchclock_v2` (the demo, `?demo=1`, uses `punchclock_demo` instead, see "Demo mode"). The entire UI is in Swedish. Sync is additive: the backend is only used to push/pull state between devices.

### Routing

TanStack Router with file-based routes. There is one real route:

- `src/routes/index.tsx` → mounts `<PunchClock />`
- `src/routes/__root.tsx` → bare `<Outlet />` + 404 component
- `src/router.tsx` → `getRouter()` factory; `routeTree.gen.ts` is auto-generated on build

### State management

`PunchClock.tsx` (the shell) owns all runtime state: profile, schedules, reporting mode, sessions, absences, expenses, travel, vacation, and the day-status state (confirmed days, locked months, adjustments, audit log), plus the current tab. Views in `src/views/` get data and callbacks as props and own nothing persisted (see "Navigation & views"). `load()` reads `localStorage` synchronously before the first render and migrates old shapes; the save effect writes the whole state on every change. There is no external state library.

```
localStorage["punchclock_v2"] = AppState (src/lib/types.ts), roughly:
{
  name, department, onboardingDone,
  schedule,                 // legacy: week 1 of the period valid today (rollback aid)
  schedules,                // SchedulePeriod[] — the source of truth
  reportingMode,            // "schedule" | "punch"
  sessions, absences, expenses, travel, travelRules,
  flexBaseMinutes, flexBaseDate, vacation, trackingStartDate, scheduleExceptions,
  autoLunchThresholdMin, confirmedDays, lockedMonths, dayAdjustments, auditLog
}
localStorage["sync_token"]    = "<JWT>"   // set only when sync is configured
localStorage["sync_username"] = "<username>"
localStorage["sync_phone"]    = "+46…"    // display copy of the SMS-recovery number
localStorage["sync_rev"]      = "<ms>"    // last server revision this device has seen
localStorage["sync_dirty"]    = "1"       // local edits the server hasn't acknowledged
localStorage["sync_error_log"] = [...]    // last 10 sync failures (device-local, never synced)
localStorage["punchclock_import_undo"] = {...}  // one pre-import snapshot (device-local, never synced)
localStorage["punchclock_banner_dismissed"]     // per-day schedule-banner dismissals (device-local)
localStorage["min-tid-theme"]  = "light"|"dark"  // absent = follow the device (device-local, see "Theme")
localStorage["min-tid-accent"] = "hav"|…         // Färgtema; absent = orange (device-local)
IndexedDB "min-tid-sync" / "keys"               // the sync encryption key (src/lib/keyStore.ts)
```

Everything except the sync, undo, banner and theme keys and IndexedDB is synced (as `SyncState`, encrypted). `onboardingDone` is never synced.

`trackingStartDate` (YYYY-MM-DD, optional) anchors flex accrual. It is set by the first registration (first punch-in, or "Enligt schema", an adjustment, a confirmation, added time or an absence; see "Flex anchor" below); for migrating users it's backfilled in `load()` from the earliest session date so historic flex stays sensible. It round-trips through sync (`SyncState.trackingStartDate`).

### Date keys are local (`ymdLocal`)

Every day key (`YYYY-MM-DD`) is a **local** date. Build one with `ymdLocal(date)` / `todayLocal()` from `src/lib/dates.ts`, or do whole-day arithmetic on the strings with `addDaysStr` / `mondayOfStr` from `schedule.ts` (DST-safe). Never use `new Date(ms).toISOString().slice(0, 10)`: it is UTC, so in Sweden (UTC+1/+2) a session at 00:30 lands on the previous day and a local-midnight `Date` (every calendar cell) rolls back a day. A session belongs to the local day of its check-in. Tests run with `TZ=Europe/Stockholm` (`vitest.config.ts`).

### Mobile layout invariant

The bottom nav is **not** `fixed bottom-0` — that breaks on mobile Safari when the URL bar appears/disappears. Instead:

- Outer wrapper: `fixed inset-0` (locks to viewport)
- Inner container: `h-full flex flex-col`
- `<header>` and `<nav>`: `shrink-0`
- `<main>`: `flex-1 min-h-0 overflow-y-auto`

This keeps the nav anchored to the visible viewport bottom while only the main area scrolls. Don't reintroduce `min-h-screen` + `fixed bottom-0`.

### Desktop layout (md and up)

Taken from Bytefest-app's DESIGN.md ("phone AND desktop, equally"). Below `md` (768 px) the app is the 480 px column above. From `md`:

- The bottom nav is `md:hidden`; a left sidebar (`<aside>`, `SideNavItem`) holds the logo and Idag / Kalender / Rapport / Mer.
- Header, sync banner and `<main>`'s content share one centred column: `md:max-w-3xl lg:max-w-5xl` (main keeps full width so its scrollbar sits at the window edge).
- Views use the width: Today is two columns at `lg` (the day left, flex + "Att åtgärda" right); Mer puts its groups in two columns.
- **Kalender under Idag** (1.5.0): when `CALENDAR_UNDER_TODAY_QUERY` matches (`src/hooks/useMediaQuery.ts`: `(min-width: 768px), (min-height: 860px)`, i.e. desktop and tall phones) the shell renders `<Calendar>` in a `<section id="kalender">` under `<Today>` in the same scroll. `view === "calendar"` then shows Idag (`shownView`) and scrolls to the section; Idag scrolls to the top (`navTick` re-triggers the scroll when the same tab is tapped again). The nav highlights Idag or Kalender from an IntersectionObserver on the section (`activeNav`). `reviewMonth` works the same way. Smaller phones keep two tabs.
- Every bottom sheet becomes a centred dialog (`md:items-center`, `md:max-w-[560px]`, `md:rounded-[28px]`, the drag handle `md:hidden`); `.pc-sheet` gets a fade-in instead of the slide-up (styles.css). New sheets: use `Sheet` from `ui.tsx`, or copy those classes.

### Navigation & views (PR 5)

Bottom nav: **Idag / Kalender / Rapport / Mer**. `PunchClock.tsx` is the shell: state, `load()`/`save()`, the sync engine, every modal/sheet, the toast and the nav. What a tab shows is a view in `src/views/` that receives data and callbacks as props (no view owns persisted state):

| View           | Shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Today.tsx`    | The day (date, schedule, status chip, the running clock and "Du kan gå hem kl." while checked in) and always three buttons side by side: **Stämpla in** · **Enligt schema** · **Stämpla ut** (see "Three buttons"), then "Justera dag" / "Frånvaro", flex card, today's entries, `AttendCard`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `Calendar.tsx` | Month grid coloured by `DayStatus` (missing = red ring, unconfirmed = grey ring, locked month = lock icon), a list mode, the review card ("Genomgång av <månad>: N av M", `monthReview`) with "Bekräfta <månad>" (disabled while days are open) / "Lås upp månaden". Tap a day → `DaySheet` with the entries and the `explanation` lines under "Så räknades dagen". **Välj dagar eller period** (a button at the top of the calendar card) = multi-select (grid or list, across months): click days, Shift + click selects the range from the last clicked day (a second Shift + click from the same day replaces that range), "Fyll period" for touch; the bar has a "Period" field that shows the selection as "4 nov – 6 nov, 10 nov" and takes typed periods (`src/lib/period.ts`); buttons OK / Sjuk / VAB / Semester / Flex / Mer → `bulkStatus`. From md the rows grow with the window height (`.pc-cal-cell` in styles.css, clamped 44–96px, so high browser zoom keeps 44px); from lg the review card and the bar sit in a 300px side column |
| `Report.tsx`   | Period (month or range), totals, absences by category, expenses (add/delete), export: text share, CSV, plus the slots below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `More.tsx`     | Profile, Schema, Frånvaroregler, Synk och säkerhet (`SyncSecuritySheet`, keeps the green "Krypterad på enheten · AES-256" status), Automatisering, Om appen, plus the slots below. Every old entry point (the gear, "Planera dagar", automation, sync) lives here now                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

The mode shown is `resolvedMode = reportingMode ?? resolveReportingMode({ sessions })`. Everything a view shows about a day comes from one `DayContext` (`flexCtx`): `evaluateDay`, `computeFlex`, `buildReport`. Views never compute flex or norm math.

**Day actions.** Views call `DayActions` (`src/views/types.ts`): `enligtSchema`, `undoSchema`, `adjust`, `absence`, `addTime`, `editSession`, `deleteSession`, `deleteAbsence`, `editException`, `confirmMonth`, `unlockMonth`, `removeAdjustment`, `bulkStatus` (multi-day status, `src/lib/bulk.ts`), `reviewMonth` (opens Kalender on the month in Välj mode). The shell implements them and is the only place that blocks, stores and anchors.

**Locked months.** Every edit of a day (adjust, "Enligt schema", add/edit/delete a session, absences, shortened day) is blocked when `isDayLocked(date)` is true: toast "Månaden är låst…", disabled buttons, and "Lås upp månaden" on Today, in the calendar and in the day sheet (`unlockMonth` writes the audit entry). "Bekräfta <månad>" and "Lås upp" both go through `ConfirmSheet`. **Decision: live punching today stays allowed in a locked month** (check-in/out, URL actions, late punch-out): a punch records time as it happens, `evaluateDay` already lets registered days keep their real values in a locked month, and blocking the clock for the rest of a month that was confirmed early (from the 25th) would make the app unusable. Manual edits stay blocked. `SessionModal` also skips locked and adjusted days in "Flera dagar".

**Flex anchor.** Schedule-mode users never punch, so `trackingStartDate` is set by the first registration (Enligt schema, adjustment, confirmed month, added time, absence), at onboarding completion when the mode is "schedule", and when the schedule editor switches to "schedule" (`nextTrackingStart`: set only when missing, never moved).

**"Att åtgärda"** (`AttendCard`, list from `buildAttend` in `src/lib/attend.ts`): missing days (punch) or unconfirmed days (schedule) — the latest 5 plus "Visa alla (N)" — each with "Enligt schema" / "Justera" / "Frånvaro"; receipts to attach (expenses with `hasReceipt` in unlocked months, last 62 days); open sessions past `lateThresholdMs`; from the 25th the prompt "Bekräfta <månad>" (only `ready` when no day is missing or unconfirmed; otherwise the button is "Gå igenom <månad>" → `reviewMonth`).

**"Justera dag"** (`AdjustDaySheet`): start, end, rast (Auto / 0 / 30 / 45 / 60 / free), note, a live preview (`evaluateDay` with the hypothetical adjustment) and the `travelSlot`. Saving writes `dayAdjustments[date]`; an empty rast follows the lunch rule.

**Report.** `buildReport(ctx, start, end)` (`src/lib/report.ts`) is one row per day from `evaluateDay`; `buildCsv` and `buildShareText` are built from it, so CSV, share text and the flex card agree (the old per-session export is gone). "Flera dagar" in `SessionModal` is `planFill` (`src/lib/fill.ts`): a 100 % day saves the shift with the schedule lunch as `breakMinutes`; 25/50/75 % days save exactly the net time with `breakMinutes: 0`, so they cannot gain the lunch back.

**Wave 3 integration slots** (each renders nothing until filled; all are declared in one block in `PunchClock.tsx` next to the JSX, so another PR wires in with one line):

```ts
// src/views/types.ts
type Slot<T> = ReactNode | ((p: T) => ReactNode);
type ReportSlotContext = ReportPeriod & { report: Report }; // { start, end, label, fileLabel, report }
ReportSlots = { travel?: Slot<ReportSlotContext>;      // PR 8 — the "Restid" row
                vacation?: Slot<ReportSlotContext>;    // PR 7 — "Semester: 17 av 25 dagar kvar"
                excelExport?: Slot<ReportSlotContext> } // PR 6 — the "Exportera Excel" button
MoreSlots   = { travelRules?: ReactNode;               // PR 8 — "Restidsregler"
                vacation?: ReactNode;                  // PR 7 — "Semester"
                excelImport?: ReactNode }              // PR 6 — "Importera från Excel"
// <More slots={moreSlots}/>, <Report slots={reportSlots}/>, <AdjustDaySheet travelSlot={adjustTravelSlot}/>
```

More slots take a `<MoreRow icon title subtitle onClick/>` (from `components/ui.tsx`) plus whatever sheet it opens. `AdjustDaySheet` takes `travelSlot?: React.ReactNode` (PR 8 mounts `<TravelTimeEditor date={adjustDate} />`).

### Schedule data model (`src/lib/schedule.ts`)

Everything time-related flows through this file. The schedule is a list of **periods**, each holding a **rotation** of 1–8 weekly schedules:

```ts
DayConfig = { active, startTime, endTime, lunchMinutes };
WeekSchedule = Record<DayKey, DayConfig>;
ScheduleRotation = { weeks: WeekSchedule[] }; // 1–8 weeks (MAX_ROTATION_WEEKS)
SchedulePeriod = { validFrom, anchorMonday, rotation }; // YYYY-MM-DD, local dates
ScheduleSource = WeekSchedule | SchedulePeriod[];
shiftMinutes(cfg); // gross: endTime − startTime
netDayMin(cfg); // net: shiftMinutes − lunchMinutes (0 if inactive)
weeklyNetMin(week); // sum of netDayMin across all 7 days
weeklyNetMinFor(source, date); // net norm of the week containing date
```

- **State.** `PunchClock` holds `schedules: SchedulePeriod[]` (sorted by `validFrom`), persisted as `schedules` in `punchclock_v2` and in the sync payload. `reportingMode?: "schedule" | "punch"` sits next to it (`undefined` = not chosen yet; the UI shows it as "Stämpla"; the default rule belongs to the day-status work, not here).
- **Lookup.** `getEffectiveDayConfig(date, source, exceptions = {})` = `periodFor(date)` → `rotation.weeks[mod(weeksBetween(anchorMonday, mondayOfStr(date)), n)]` → weekday, then a `ScheduleException` overrides `endTime`/`lunchMinutes` on top of that day. `periodFor` is the last period with `validFrom <= date`; a date before the first period uses the first one. The modulo is positive, so dates before the anchor work. A plain `WeekSchedule` is accepted everywhere a `ScheduleSource` is (one 1-week period valid forever); `toPeriods(source)` normalises either form. `days.ts`/`flex.ts` take a `ScheduleSource`, so callers pass `schedules`.
- **Dates.** Monday math is string-based on whole-day numbers (`mondayOfStr`, `weeksBetween`, `addDaysStr`), so DST can never shift a week. Weeks run Monday–Sunday; the weekend belongs to the week whose Monday precedes it.
- **Editing.** `ScheduleEditorModal` ("Planera dagar", `src/components/schedule/`) asks "Gäller från" (default today) and calls `appendPeriod` — it adds a period (or replaces one with the same `validFrom`) and never edits earlier ones, so history keeps its norm. The anchor is derived from the start date plus "the week containing the start date is week N" (default: keeps the current rhythm if the length is unchanged, else week 1). It offers rotation length 1–8, tabs "Vecka 1…N", "Kopiera vecka 1 till alla" and the reporting-mode choice (Enligt schema / Stämpla). `WeekScheduleEditor` (Onboarding.tsx) edits a single week and is reused per tab; onboarding still produces one week, wrapped with `periodFromWeek`.
- **Migration & rollback.** `migrateSchedules({ schedules, schedule, normHours, trackingStartDate })` is the only way to load: `schedules` if valid (`parsePeriods` drops junk, caps at 8 weeks, snaps anchors to Mondays), otherwise the old single `schedule` (via `migrateSchedule`) or `normHours` becomes one period with `validFrom = trackingStartDate ?? "2000-01-01"`. `save()` also writes the legacy `schedule` field = week 1 of the period valid today (`legacyScheduleOf`), so an older build still finds a schedule.
- **Sync.** `SyncState` carries `schedules` and `reportingMode` next to the legacy `schedule`. The dirty-merge unions periods by `validFrom` (`mergePeriods`, local wins).

`DEFAULT_SCHEDULE` = Mon–Fri 08:00–17:00 with 60 min lunch (8 h net, 40 h/week).

`migrateSchedule()` handles three historical storage formats for a single week and `migrateSchedules()` wraps it for periods — always pass raw localStorage data through it when loading. The `ScheduleException` type is in `src/lib/types.ts`.

### Flex bank

Everything about a day's hours goes through **`evaluateDay(date, ctx)`** in `src/lib/days.ts` (pure, no React). The flex bank, the flex card, the week breakdown and `confirmMonth` are folds over it; the calendar and report (PR 5) read its `status` and `explanation`. Don't compute worked time or flex anywhere else.

Modules: `days.ts` (`evaluateDay`, `DayContext`, `DayStatus`, `liveDayDelta`, `resolveReportingMode`, `computeDayMinutes`, Swedish `fmtDuration`), `absence.ts` (`absenceForDay`, `getAbsencesForDate`, labels), `flex.ts` (`computeFlex`, `computeWeeklyFlex` + old-API wrappers), `confirm.ts` (confirm/lock/audit + `migrateDayStatusState` / `mergeDayStatusState` for `load()` and sync), `dates.ts` (`ymdLocal`, `todayLocal`, `weekKey`, `monthRange`, `hmLocal`). Day iteration uses `addDaysStr` / `mondayOfStr` from `schedule.ts` (DST-safe). Tests: `src/lib/__tests__/{evaluateDay,flex,confirm,absence,days,dates}.test.ts`.

```ts
evaluateDay(date, ctx) → { status, normMin, workedMin, breakMin,
  absence: { flexMin, excusedMin }, travel: { inScheduleMin, outsideMin, payrollMin, flexMin }, flexDelta,
  explanation: string[] }  // "Norm 8 h (08:00–17:00, lunch 1 h)", "Arbetat 7 h 40 min", "Flex −20 min"
ctx = { sessions, absences, schedule /* WeekSchedule | SchedulePeriod[] */, exceptions, reportingMode,
  trackingStartDate, today?, now?, autoLunchThresholdMin?, minBreak?, confirmedDays?, lockedMonths?,
  dayAdjustments?, travelFor? /* Restid hook, see "Travel time"; travel.flexMin is added to flexDelta */ }
computeFlex(ctx, { from?, to? }) → { minutes, missingDays, unconfirmedDays } // trackingStartDate..today
```

**Rules**

- Day keys are **local** (`ymdLocal`). A session belongs to the local day of its check-in (00:30 is that day; a session over midnight stays on its start day). Session time is real elapsed time in whole minutes as displayed, so 00:30–09:00 on a DST night is 7 h 30 min (spring) or 9 h 30 min (autumn).
- `normMin` = net schedule minutes from `getEffectiveDayConfig` (rotations, periods and exceptions apply). A day is "scheduled" when that is > 0.
- Absence (`absence.ts`): only on scheduled days (ignored on days off). `hours` is per day, undefined = the whole norm. Non-flex categories are `excusedMin` (lower the norm); `flex` is `flexMin` (paid by the bank). Together capped at the norm, excused first.
- **Break:** if any session (or the adjustment) carries `breakMinutes` / `breakMin`, that is used. Otherwise the schedule lunch is deducted only when the day has **exactly one** session **longer than** `autoLunchThresholdMin` (default 300). Two or more sessions = the user punched out over lunch → nothing deducted. `computeDayMinutes` (history, share text, CSV) uses the same rule.
- **Break rule** (`ctx.minBreak = { afterMin, minMin, earliestMin? }`, off when undefined; `AppState.minBreak`, `null` = off, set in Mer → Frånvaroregler → "Rastregel", suggested `DEFAULT_BREAK_RULE` = 30 min per 5 h in a row, counted from 3 h): at most `afterMin` minutes of work in a row without a break of at least `minMin`. Time stamped out counts as that break only after `earliestMin` worked minutes (before that it is only unworked time, i.e. flex minus); a shorter break is topped up, a missing one is deducted in full, short pauses never add up, and a long day needs one break per stretch. Registered breaks and the auto-lunch count as breaks placed where needed. The added minutes are `DayEvaluation.breakTopUpMin` and the explanation line "Rastregel 30 min per 5 h arbete i följd (räknas efter 3 h): 15 min till dras" (`breakRuleTopUp` in days.ts). Examples: 08–12 + 12:15–16 → 15 min more; a break 09:00–09:30 then work to 16:30 → 30 min more; lunch at 14 after 6 h → 30 min more. Persisted and synced via `migrateDayStatusState` / `mergeDayStatusState` (local wins, also `null`); `computeDayMinutes` and the Excel export take the same rule. It applies to every day, also back in time. Tests: `__tests__/minBreak.test.ts`.
- **flexDelta = worked − (norm − excused)**. A flex absence explains the missing time; it is not deducted on top (that was the 2× bug).
- What counts as worked, in precedence order: open session → `ongoing` (flex 0, `workedMin` live) · `dayAdjustments[date]` (missing start/end fall back to the schedule; on a day off both are required) · completed sessions · `confirmedDays[date]` or a locked month → per schedule · nothing.

| Day (scheduled, ≥ trackingStartDate)                         | Status                                    | workedMin      | flexDelta                 |
| ------------------------------------------------------------ | ----------------------------------------- | -------------- | ------------------------- |
| Sessions / adjustment                                        | `reported` (`partial` with absence)       | as registered  | worked − (norm − excused) |
| Absence covers the norm, nothing worked                      | `absent`                                  | 0              | −flexMin                  |
| Confirmed "Enligt schema" or locked month                    | `reported` (`partial` with absence)       | norm − absence | −flexMin                  |
| Nothing, punch mode                                          | `missing` (listed)                        | 0              | −flexMin (0 without flex) |
| Nothing, schedule mode                                       | `unconfirmed` (listed)                    | norm − absence | −flexMin                  |
| Open session (any day)                                       | `ongoing`                                 | live           | 0                         |
| Not scheduled                                                | `off`, or `reported` if worked            | worked         | worked                    |
| Future day / before trackingStartDate / no trackingStartDate | `off` (registered days keep their status) | —              | 0                         |

**Today** keeps the old baseline so the card never goes red in the morning: an open session → `ongoing`, 0. Punched out (≥ 1 completed session, no open one), an adjustment, a confirmation or a whole-day absence → settled at once and counted (as before: the moment you punch out). Nothing registered → `ongoing` with flex 0 until the scheduled end of the shift, then `missing` / `unconfirmed` like a past day. A partial absence alone does not settle today.

**Ange tid** (1.14.0): the middle button on Idag is now "Ange tid" (`actions.addTime(today)` → `SessionModal`, prefilled from the schedule, Start and Stopp side by side with a clear × each, fits a phone screen). It replaces the "Enligt schema" button described below; `enligtSchema` remains in the day sheet and "Att åtgärda". Saving the untouched shift on an empty day stores the schedule lunch as `breakMinutes`. While punched in the button edits the running session (start prefilled, end empty).

**Three buttons** (1.10.0, `src/views/Today.tsx` `DayButton`, `WhenStartedModal.tsx`, `src/lib/forgotIn.ts`): there is no choice between punching and following the schedule any more (`reportStyle.ts`, "Stämplare"/"Justerare", Mer → "Hur du rapporterar" are gone). Idag always has **Stämpla in** (`requestCheckIn`, disabled while a session runs), **Enligt schema** (`actions.enligtSchema`; disabled when locked, unscheduled, checked in or already confirmed, which shows the green "Bekräftad · Ångra" card) and **Stämpla ut** (`handleCheckOut`): with a running session it is the normal check-out (short-session / late-punch-out guards); without one it opens `WhenStartedModal` ("När började du?", preset "Schemats start", or "Annan tid" with the clock; blocked in a locked month) and `handleWhenStarted` adds a manual session start → now via `addSessions` (`sessionUntilNow`, null under 5 min). The primary (orange) button is Stämpla in when idle and Stämpla ut while checked in. Everyone reports the same way: `migrateDayStatusState` and the sync merge always set `reportingMode` "schedule" (a stored "punch" from older builds is overwritten), so unregistered past days are `unconfirmed`, never `missing`, and the old "checka in?" start nudge (punch only) is gone. Note this means a former punch user's unregistered days now read as per schedule instead of −norm flex. The `punch` value still exists in `evaluateDay` and the tests. Tests: `__tests__/forgotIn.test.ts`.

**Start-time check** (`src/lib/startFlex.ts`, `StartTimeModal.tsx`): fixed at `START_FLEX_MIN` = 60 minutes for everyone, no setting in the UI and nothing in `AppState` or sync (1.10.0; `startFlexMin` was removed). A hidden per-device override: `?startflex=<min>` (0 = never ask, `default` = back to 60) is validated (0–360), stored in `localStorage["min-tid-startflex"]` (device-local, never synced), stripped from the address bar (`consumeStartFlexFromUrl`, called once on mount next to the URL actions) and read by `readStartFlexMin`. `startFlexCheck({ flexMin, cfg, date, nowMs, hasSessionToday })` returns null (punch in at once) unless the day is scheduled, today has no session yet (only the FIRST check-in is checked) and the time is more than `flexMin` minutes before/after the scheduled start; otherwise `{ kind: "early" | "late", scheduledStart… }`. `PunchClock.requestCheckIn` is the one funnel for the button and URL actions (`?action=in`); it opens `StartTimeModal` (Stämpla in nu / enligt schema when late / Sätt starttid, never in the future) and `handleStartChoice` calls `doCheckIn(source, startMs)`. It only picks the session's start; flex math is untouched. Tests: `__tests__/startFlex.test.ts`.

**Reporting mode** (`AppState.reportingMode`): always "schedule" since 1.10.0 (see "Three buttons"); `resolveReportingMode` stays in days.ts for the lib-level punch tests. The mode only decides missing vs. unconfirmed; it never changes flex minutes.

**Locked months** (`confirm.ts`): `lockedMonths["YYYY-MM"] = { at, by }`. `isDayLocked(date, state)` is true for every day of the month — the UI must block edits there (PR 5). In a locked month an unregistered day reads as `reported` per schedule; registered days keep their real values. `confirmMonth(month, ctx, { at, by, auditLog })` locks and appends `{ at, action: "confirm", month }`. **It never confirms days itself** (1.2.0: the user must go through the month): it refuses with the list while `missing` days (punch) or `unconfirmed` days (`reason: "unreviewed-days"`, schedule) exist up to today, and refuses a locked or not-yet-started month. Confirming early (from the 25th) is allowed: the rest of the month then reads as per schedule. `unlockMonth` removes the lock and logs `{ action: "unlock" }`; explicitly confirmed days stay confirmed. `confirmDay` / `unconfirmDay` refuse on locked days. All return new values; PunchClock stores them.

**Persisted fields** (all optional on `AppState`, defaulted by `load()` via `migrateDayStatusState`, synced via `SyncState`): `reportingMode`, `autoLunchThresholdMin` (300), `confirmedDays`, `lockedMonths`, `dayAdjustments` (`{ date, start?, end?, breakMin?, note? }`), `auditLog`, plus `Session.breakMinutes`. Dirty-sync merge (`mergeDayStatusState`): confirmed days and locked months are a union, adjustments a union by date (local wins), the audit log a union by `at` + action, sorted.

**Flex card** (`views/Today.tsx`, figures from the shell): total = `flexBaseMinutes + computeFlex(ctx).minutes`; "Veckan" / "Månaden" = `computeFlex` over the local week / month (today included once settled); "Idag" = `liveDayDelta(evaluateDay(today))` (worked − expected while the day is open, display only); "Visa veckor" = `computeWeeklyFlex(ctx, 12)` with local Monday keys. Next to the balance: "· N dagar saknas" (punch) or "· N ej bekräftade" (schedule).

**Old API** (`computeFlexMinutes`, `computeTodayContribution`, `computeTodayDelta`, `computeWeeklyFlexBreakdown`) are thin wrappers over the above in punch mode with no confirmations; `computeFlexMinutes` still covers past days only. Prefer `computeFlex` / `evaluateDay` in new code.

### Multi-day status and manual flex (1.2.0)

- **`src/lib/bulk.ts`** — `applyBulkStatus(days, status, state)` with `status` = `{ kind: "ok" }` (Enligt schema on scheduled days up to today) | `{ kind: "absence", category }` | `{ kind: "clear" }`. Setting a status **replaces** the day's absences (`removeDaysFromAbsences` splits a longer period; the first piece keeps its id, pieces without a scheduled day are dropped) and its confirmation; sessions and adjustments are never touched. Absences are written as full-day periods: `groupIntoPeriods` joins selected days across unscheduled, unlocked gaps (Mon–Fri + Mon–Fri = one entry). Future days are allowed for absences only. Locked days, days off and (for OK) future days come back in `skipped`, which the shell's toast reports.
- **`src/lib/period.ts`** — the "Period" field in Kalender's Välj bar. `daysToPeriods` / `formatPeriods` write the selection as "4 nov – 6 nov, 10 nov" (the year only when it is not the one on screen, and on both ends of a period over New Year); `parsePeriods(text, refYear)` reads it back (comma / `;` / "och" between periods; a date as `2026-11-04`, `4/11`, `4.11`, `4 nov`, `4 november 2026`; a period with a dash or "till", or `4–6 nov`). A date without a year takes the other end's year, else the year on screen. It never guesses: unreadable text, a day that does not exist, a period that ends before it starts (also over New Year without the first year) or one longer than `MAX_PERIOD_DAYS` is an `error`, and the selection is left as it was. `periodsToDays` drops locked days (the field says how many); `rangeDays` is the inclusive day list used by Shift + click and "Fyll period". Typing updates the selection live; the calendar jumps to the typed month on blur. Tests: `__tests__/period.test.ts`.
- **`src/lib/flexAdjust.ts`** — `AppState.flexAdjustments: FlexAdjustment[]` (`{ id, date, minutes (signed), note?, at }`), entered in the flex sheet ("Justera saldo manuellt", blocked in a locked month). Not part of any day: `evaluateDay` ignores them; `computeFlex` adds those dated inside its range up to today (also without a `trackingStartDate`), so the balance, Veckan/Månaden and the week breakdown include them; `buildReport` adds them to `totals.flexMin` and lists them in `report.flexAdjustments` (share text "Manuella flexjusteringar"). Persisted in `load`/`save`/`applyRemoteState`, synced as `SyncState.flexAdjustments`, dirty merge = union by id, local wins (`mergeFlexAdjustments`). Not in the Excel export yet.
- **`ThemeToggle.tsx`** — sun/moon in the header; flips `setThemeChoice("light" | "dark")` from the resolved theme.

### Red days and week numbers (1.5.0)

- **`src/lib/holidays.ts`** — `holidaysOf(year)` (Swedish public holidays, red, plus the named eves Påskafton / Midsommarafton / Julafton / Nyårsafton, not red; Easter by the Gregorian algorithm, Midsommardagen and Alla helgons dag = the Saturday in a fixed week), `holidayOn(date)`, `isRedDay(date)` (Sundays + public holidays). Calendar grid (red date, name in the cell from lg), list, `DaySheet` and the Idag header. **From `FREE_HOLIDAYS_FROM` (2027-01-01, 1.12.0)** `freeHolidayOn(date)` (public holidays, Midsommarafton, Julafton, Nyårsafton) makes `getEffectiveDayConfig` return `active: false`: no norm, no flex minus, no vacation day, work is all plus. Earlier dates are display only (absence "Helgdag"). There is no per-user switch. Tests: `__tests__/holidays.test.ts`.
- **Week numbers** — `weekOf(date)` / `weekLabel(date, long?)` in `format.ts` ("v. 49" / "vecka 49", ISO weeks). Calendar grid has a week column (`GRID_COLS`), the list groups by week, and Idag, `DaySheet` and "Att åtgärda" show the week where it fits.

### Excel import and export (`src/lib/excel/`)

SheetJS **0.20.3** is vendored (`vendor/xlsx-0.20.3.tgz`, `"xlsx": "file:vendor/xlsx-0.20.3.tgz"`; sha512 is in `package-lock.json`). Never install the npm `xlsx` package (stuck at 0.18.5). It is only ever loaded with a dynamic `import("xlsx")` (`loadXlsx` in `parse.ts`), so it is a separate chunk; `ImportModal` is `React.lazy` in PunchClock and the export code is a dynamic import too.

| File                              | Role                                                                                                                                                                                                                                                                                                                   |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lists.ts`                        | Sheet names, headers, Listor type lists (label → `AbsenceCategory` / `ExpenseCategory`), example marker, `TEMPLATE_VERSION` (1)                                                                                                                                                                                        |
| `cells.ts`                        | Pure cell parsers: Excel serial or text dates (`2026-03-04`), times (`08:00`, day fractions), numbers with decimal comma, Ja/Nej; `localTimestamp` / `localTimeExists` (DST gap)                                                                                                                                       |
| `parse.ts`                        | `parseWorkbook(file)` → `{ sessions, absences, expenses, travel, balances, errors: {sheet,row,message}[], duplicates, rows, skippedExamples }`. Sheets are optional, headers are matched by name, bad rows become errors, "EXEMPEL" rows are skipped, date+start duplicates inside the file are listed in `duplicates` |
| `plan.ts`                         | `buildImportPlan(parsed, state)` (the preview: locked months and future sessions are row errors, duplicates against existing data, new trackingStartDate, days to confirm) and `applyImportPlan(plan, state)` → `ImportPatch`; `snapshotOf(state)` is what undo restores                                               |
| `undo.ts`                         | `localStorage["punchclock_import_undo"]` — one pre-import snapshot, device-local, never synced                                                                                                                                                                                                                         |
| `template.ts` / `templateData.ts` | `buildTemplate()` returns `docs/min-tid-importmall.xlsx` byte for byte (embedded base64; SheetJS CE cannot write validations/styles/comments). A test keeps the two in step — regenerate `templateData.ts` when the docs file changes                                                                                  |
| `export.ts`                       | `buildReportWorkbook(state, start, end)`: Sammanfattning + Pass, Frånvaro, Utlägg, Saldon, hidden Listor (same layout as the template, so it can be re-imported). Per day from `evaluateDay`. Hooks for PR 8: `extraSheets`, `extraSummary`, `travelFor`                                                               |

Rules: times are wall-clock Europe/Stockholm = device-local (`new Date(y, m-1, d, hh, mm)`; a time in the spring DST gap is a row error). Empty "Rast (min)" = no registered break (the normal auto-lunch rule applies); a number becomes `Session.breakMinutes`. Unknown absence/expense types are row errors, never guessed; "Resetimmar" is not importable as an expense (use the Restid sheet). Imported days up to today go into `confirmedDays`. `trackingStartDate` moves to the earliest imported session/absence/travel day (and to the day after "Per datum" when Saldon has a flex balance). **Saldon** sets `flexBaseMinutes` = hours × 60 and `flexBaseDate` = "Per datum": the balance is at the END of that day, so `evaluateDay` (`DayContext.flexBaseDate`) gives every day `<= flexBaseDate` `flexDelta` 0 (status, worked and norm unchanged; unregistered days there read as `off`; explanation "Ingår i importerat flexsaldo per …"). `computeFlex`, the report and the calendar all inherit it because they fold `evaluateDay`; PunchClock passes `flexBaseDate` in `flexCtx`. Vacation columns go to `vacation.opening = { asOf, daysLeft, savedDays }` (PR 7 consumes it). Restid rows become `TravelEntry` (from/to, destination, note, fresh id) in `applyImportPlan` (`patch.travel`, also in the undo snapshot; a row with the same date + Från as a stored trip is a duplicate). `ImportModal` gets `hasTravelSupport` and shows "N restider".

### Semester (`src/lib/vacation.ts`, `VacationCard.tsx`)

Pure balance logic; settings live in `AppState.vacation?: VacationSettings` (`daysPerYear` 25, `yearStart` "04-01", `allowHalfDays` false, optional `opening { asOf, daysLeft, savedDays }`). `parseVacation` sanitises on `load()`/sync; undefined = defaults. Persisted in `load`/`save`/`mergeSyncState`/`applyRemoteState` and `SyncState.vacation`.

- **Consumption:** a semester absence consumes 1 day per **scheduled** day (`getEffectiveDayConfig` active, net > 0, rotation-aware). Weekends, rotation days off and days with a `helgdag` absence consume 0. A semester entry with `hours` below the norm is a partial day: 1 day if `allowHalfDays` is off; else rounded to the nearest 0.5 (min 0.5). Entries on one day add up, capped at the norm.
- **Balance:** the vacation year runs `yearStart` → day before the next. Without `opening`: `daysPerYear` − consumed in the year. With an `opening` whose `asOf` is inside the year: `opening.daysLeft` − consumed after `asOf`; an older opening is ignored. `savedDays` are shown separately. Planned (future) semester counts as consumed.
- **API:** `vacationBalance(state, today)`, `vacationLine`, `balanceWarning`, `vacationWarning(state, newAbsence)` (AbsenceModal shows it live, never blocking save), `vacationDaysOn/Between`, `vacationYearOf`, `parseVacation`, `resolveVacation`, `fmtDays`.
- **UI:** `<VacationCard state today onChange compact? />`; `compact` renders only the line + warning (`reportSlots.vacation`); `bare` drops the card chrome (inside the Mer → "Semester" sheet, `moreSlots.vacation`).

### Travel time (Restid)

Pure rules in `src/lib/travel.ts`; UI in `TravelTimeEditor.tsx` (a day's trips) and `TravelRulesEditor.tsx` (rules), both controlled and standalone; `TravelUi.tsx` holds what PunchClock mounts: `TravelRulesRow` (`moreSlots.travelRules`, a MoreRow + Sheet), `TravelReportRow` (`reportSlots.travel`, from `report.totals.travel`), and `TravelTimeEditor` goes into `adjustTravelSlot` (it saves immediately, independent of the sheet's Spara).

- Data: `AppState.travel?: TravelEntry[]` (`{ id, date, from?, to?, durationMin?, destination?, note?, imported? }`; UI entries always have from/to, imported ones only `durationMin`) and `travelRules?: TravelRules` (`outside: 'payroll'|'flex'|'none'` default payroll, `factor` 1, `maxPerDayMin?`, `excludeNight` false). Both persist via `load()`/`save()`, sync (`SyncState`) and the dirty merge (`mergeTravelState`: union by id, local wins; rules local).
- `splitTravel(entry, dayConfig, rules)` / `splitTravelDay(entries, cfg, rules)` → `{ inScheduleMin, outsideMin, payrollMin, flexMin }`. Inside the effective schedule window = worked time (no factor). Outside = `outsideMin` (after night exclusion), credited as `round(outside × factor)`, then capped by `maxPerDayMin` (cap is per day and AFTER the factor), routed by `rules.outside` ('none' → 0/0). Times are wall-clock minutes (DST not corrected); a trip across midnight is outside after 24:00; a non-scheduled day is all outside; a duration-only entry counts entirely as outside. Overlap with punched sessions is not removed.
- `makeTravelFor(travel, rules)` builds evaluateDay's `ctx.travelFor` hook (PunchClock's `flexCtx`). **Flex rule (days.ts):** `flexDelta += travel.flexMin` on every day that counts: not future days, not before `trackingStartDate`, not while status is `ongoing`; `missing` and `unconfirmed` days included. `inScheduleMin` is never added to workedMin (the schedule or the punch already covers it); `payrollMin` never touches flex. The explanation says "Restid inom schemat … – ingår i arbetstiden" and "Restid utanför schemat … → lön / flex +… / räknas inte". `liveDayDelta` adds the flex for a `missing` day only. `buildReport` rows/totals carry `travel`; a day off with travel is listed so report total == flex card; CSV has "Restid (min)" and "Restid till lön (min)".
- Excel export: `src/lib/excel/travelExport.ts` `buildTravelExport(travel, rules, cfgFor, start, end)` → `{ extraSheets, extraSummary, travelFor }` passed to `buildReportWorkbook` (sheet "Restid": Datum, Från, Till, Resmål, Inom schema, Utanför schema, Till lön, Till flex, Kommentar; summary gets Restid totals incl. payroll hours). Datum/Från/Till/Resmål/Kommentar are read back by the importer; midnight-crossing and duration-only trips are exported but not re-importable.
- Migration (`migrateTravelState`, in `load()` and `applyRemoteState`): `resetimmar` expenses (the old form only had a kr "Belopp" field, so the amount is read as hours, 0 < h ≤ 24) become `imp-<expenseId>` entries with `durationMin`, `imported: true` and the original amount in the note; anything else stays an expense. Idempotent. `ExpenseModal` no longer offers the category but the type and `EXPENSE_META` keep it so unmigrated legacy rows still render.

### Resmål och återkommande utgifter (`src/lib/presets.ts`, `PresetsUi.tsx`)

Genvägar, inte scheman: en mall används alltid på ett datum som användaren väljer. `AppState.tripPresets?: TripPreset[]` (`{ id, name, from, to, km?, note? }`, from/to krävs) och `expensePresets?: ExpensePreset[]` (`{ id, name, category, amount?, km?, hasReceipt, note? }`; milersättning kräver km, övriga belopp). `parseTripPresets` / `parseExpensePresets` sanerar i `load()`, `applyRemoteState` och sync; dirty-merge = union by id, local wins (`mergePresets`); båda följer `SyncState` (`tripPresets`, `expensePresets`).

- `applyTripPreset(preset, date)` → `{ travel, expense? }`: restiden (destination = namnet) och, om resmålet har km, en milersättning som restiden pekar på via `linkedExpenseId`. `TravelTimeEditor` tar bort den länkade utgiften när resan tas bort (`onRemoveExpense`). `applyExpensePreset(preset, date)` → `ExpenseEntry`.
- UI: Restid (Justera dag) visar resmålen som knappar och har fälten Km + "Spara som resmål" för nya resor; `ExpenseModal` visar "Återkommande" som knappar som fyller i formuläret (datum väljs fritt) och har "Spara som återkommande utgift"; Mer → "Resmål och återkommande utgifter" (`PresetsRow`, slot `moreSlots.presets`) skapar och tar bort mallar.

### Demo mode (`?demo=1`, `src/lib/demo.ts`)

Opening the app with `?demo=1` shows eight weeks of made-up data for "Anna Demo" (Enligt schema, a two-week rotation with Friday off in week 2, one semester week, one VAB day, two unconfirmed days, a trip outside the schedule, some expenses, the oldest full month confirmed and locked) under a banner "Demoläge – inget sparas" with "Avsluta demo". `buildDemoState(today)` is pure and deterministic and builds everything relative to today, so the demo never goes stale; `__tests__/demo.test.ts` runs it through `evaluateDay` / `computeFlex` / `vacationBalance` for every day of two years.

The rules that keep the user's real data safe (all enforced in `PunchClock.tsx`, checked by a browser run with a storage/network audit):

- Demo mode is read once per page load (`isDemoSearch(location.search)`); leaving it is a full navigation.
- `load(demo)` never reads any key in demo: it returns the seed. `save(data, demo)` writes `punchclock_demo` (`storageKeyFor`), and `pagehide` removes it again, so edits survive neither a reload nor leaving the page, which is what the banner promises. Every `?demo=1` entry starts fresh.
- Sync is off: `shouldSync(demo, token)` gates every push/pull/effect, `syncTokenRef` is null, and the sync keys (`sync_*`), the IndexedDB key store and `punchclock_import_undo` are never read or written. No request to `/api` is made. `SyncModal` (which mounts `RecoveryKeySheet`) is not mounted, "Synk och säkerhet" says sync is off, the Excel import row only shows a toast (Excel export works), and URL actions (`?action=`) are ignored.
- "Avsluta demo" removes `punchclock_demo` and navigates to `exitDemoUrl` (same address without `demo`), which loads the untouched real app. Onboarding never shows in demo (`onboardingDone: true`).

### Components

| File                                                               | Responsibility                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PunchClock.tsx`                                                   | Shell — state, persistence (`load`/`save`), sync engine, all modals and sheets, toast, bottom nav (Idag / Kalender / Rapport / Mer) and the wave 3 slot block. See "Navigation & views"                                                                                                          |
| `src/views/{Today,Calendar,Report,More}.tsx`                       | The four tabs; props only, no persisted state. Contracts (`DayActions`, `ReportSlots`, `MoreSlots`) in `src/views/types.ts`                                                                                                                                                                      |
| `AdjustDaySheet.tsx`                                               | "Justera dag": start, end, rast, note, live preview, `travelSlot`                                                                                                                                                                                                                                |
| `AttendCard.tsx`                                                   | "Att åtgärda": missing/unconfirmed days (latest 5 + "Visa alla"), receipts, long sessions, "Bekräfta <månad>" from the 25th                                                                                                                                                                      |
| `DaySheet.tsx`                                                     | Calendar day: entries, quick actions, "Så räknades dagen" (`evaluateDay` explanation), lock + "Lås upp månaden"                                                                                                                                                                                  |
| `SessionModal.tsx`, `DayExceptionModal.tsx`                        | "Lägg till tid" / "Redigera pass" (incl. "Flera dagar" via `planFill`) and "Ändra schema för dag"; moved out of PunchClock                                                                                                                                                                       |
| `ConfirmSheet.tsx`, `SyncSecuritySheet.tsx`, `ui.tsx`, `dayUi.tsx` | Confirm/unlock month sheet; "Synk och säkerhet" (green encryption status, routes to SyncModal/SettingsModal); shared presentational pieces (icons, `Sheet`, `MoreRow`, `MonthPicker`, `SessionRow`, status chip, schedule banner)                                                                |
| `src/lib/{attend,report,fill,today,format}.ts`                     | Pure, tested helpers: attention list, per-day report/CSV/share text, multi-day fill, leave time + flex anchor, Swedish formatting                                                                                                                                                                |
| `Onboarding.tsx`                                                   | First-run flow with welcome (incl. a "Titta runt i en demo först" link to `?demo=1`) → info/login → choice → schedule → sync. Exports `WeekScheduleEditor` used by both onboarding and the schedule editor                                                                                       |
| `SettingsModal.tsx`                                                | Bottom sheet (Mer → Redigera profil) for editing name + department and the sync account: sync code, SMS-recovery phone, disconnect, delete account, troubleshooting panel; shows the app version. Takes `demo` and then never reads the sync keys                                                |
| `ImportModal.tsx`                                                  | Bottom sheet "Importera från Excel" (More row, lazy-loaded): download the template, pick a file, preview counts and row-numbered errors, "Importera" (stores the undo snapshot first), "Ångra senaste import". Owns no state — gets the importable slice, returns an `ImportPatch` via `onApply` |
| `AbsenceModal.tsx`                                                 | Bottom sheet for logging absence entries (VAB, semester, etc.)                                                                                                                                                                                                                                   |
| `ExpenseModal.tsx`                                                 | Bottom sheet for logging expense entries (milersättning with km, kost, etc.)                                                                                                                                                                                                                     |
| `SyncModal.tsx`, `RecoveryKeySheet.tsx`                            | Bottom sheets for setting up encrypted sync on an existing device (create code or restore), re-login and SMS recovery; the one-time recovery key. The shell does not mount them in demo (RecoveryKeySheet would open the IndexedDB key store)                                                    |
| `FlexBreakdownModal.tsx`                                           | Bottom sheet showing total flex + the last 12 weeks of flex broken down individually                                                                                                                                                                                                             |
| `LatePunchoutModal.tsx`                                            | Bottom sheet that intercepts punch-outs after a 4+ hour active session — offers "use now", a custom end-time picker, or cancel                                                                                                                                                                   |
| `AutomationModal.tsx`                                              | Bottom sheet ("Automatisera in/ut-checkning", opened from settings) — QR codes (via `uqr`), printable office signs, iOS Shortcuts recipes for WiFi/NFC punching, install-to-home-screen instructions                                                                                             |
| `src/lib/schedule.ts`                                              | Pure schedule types, constants, calculations, and localStorage migration                                                                                                                                                                                                                         |
| `src/lib/sync.ts`, `crypto.ts`, `keyStore.ts`                      | Encrypted sync client: derives keys from the secret, encrypts/decrypts the state, keeps the device key in IndexedDB, wraps every server call (see "End-to-end encryption"). Same exported signatures the UI always used                                                                          |
| `src/lib/demo.ts`                                                  | `?demo=1`: `buildDemoState(today)` seed, `storageKeyFor`, `shouldSync`, `exitDemoUrl` (see "Demo mode")                                                                                                                                                                                          |
| `src/lib/actions.ts`                                               | URL actions (`?action=in\|out\|toggle&source=…`): parse-and-strip from the address bar, build trigger URLs, 2-min dedupe window                                                                                                                                                                  |

### URL actions & automation

Any trigger that can open a URL punches the clock — printed QR codes, NFC tags and WiFi join/leave via iOS Shortcuts automations, and PWA home-screen shortcuts. See `docs/ios-automation.md`. Invariants:

- `consumeActionFromUrl()` strips the params via `history.replaceState` so a reload never re-punches. Call it only once, on mount.
- Execution is schedule-aware: auto check-in on an inactive day requires confirmation; duplicates within 2 minutes are swallowed; auto check-out goes through the same short-session/late-punchout guards as the button.
- Sessions record their trigger in `Session.source` (optional — absent for plain button punches); it round-trips through localStorage and sync untouched.
- Schedule nudge banners ("Enligt schemat började du 08:00 — checka in?") are derived state re-evaluated by the 10 s tick; per-day dismissals live in `localStorage["punchclock_banner_dismissed"]` (device-local, never synced).

### PWA

`public/` holds `manifest.webmanifest` (standalone display + app shortcuts that use URL actions), `icon.svg`, `apple-touch-icon.png` (regenerate with `node scripts/gen-icons.mjs`) and `sw.js` — a network-first service worker (fresh deploys always win; offline falls back to cache; `/api` is never intercepted). The SW is registered from `src/main.tsx` in production builds only.

### Onboarding flow

The onboarding component is a small state machine on `step`:

```
welcome ─┬─► info → choice → schedule → sync (create / restore / skip) → done
         └─► login (username + secret → syncLogin) → done
```

- **welcome** asks "Ny användare" vs "Återkommande användare"
- **login** is a returning-user shortcut: one screen with username + secret, calls `syncLogin`, and seeds the local state from the synced payload (name, department, schedule, sessions, absences, expenses, flexBaseMinutes) — the user never re-enters anything
- **sync** within the new-user flow has three sub-steps: choose / create / restore. "Create" requires a unique username paired with a secret.

`StepDots` shows `current={N} total={3}` (choice, schedule, sync) only for the post-welcome screens.

### Modal pattern

All modals are bottom sheets. They use `if (!open) return null` — the component instance stays mounted, so **state does not auto-reset on close**. Any modal that re-opens with fresh prop values must sync them via:

```ts
useEffect(() => {
  if (open) {
    setState(prop);
  }
}, [open]); // eslint-disable-line react-hooks/exhaustive-deps
```

### Product name (branding)

The visible product name is configurable so a derived product (Timsam, a private fork that merges this repo) needs **no code changes**. Default `min-tid`.

- **Client:** `VITE_APP_NAME` at build time. React code uses `APP_NAME` from `src/lib/brand.ts`; `index.html` and `public/manifest.webmanifest` hold the placeholder `__APP_NAME__`, which the `brand` plugin in `vite.config.ts` fills in (dev server and build). Pure helpers in `src/lib/brandText.ts`, test in `__tests__/brand.test.ts`. Docker: `--build-arg VITE_APP_NAME=Timsam` (`.dockerignore` excludes `.env.*`, so use the build arg).
- **Server:** `APP_NAME` at runtime for SMS texts and the startup log; `ELKS_FROM` is the SMS sender.
- **Never put a fixed product name in `src/` or in those two files.** Use `APP_NAME` / the placeholder. Storage keys, IndexedDB `min-tid-sync`, crypto labels `min-tid/v1/*` and `min-tid-importmall.xlsx` are data/protocol identifiers and are **not** branded.

### Styling

Tailwind CSS v4 with custom `pc-*` design tokens defined in `src/styles.css`. Key tokens: `pc-orange` (accent, #ff5f00 by default), `pc-ink` (body text), `pc-bg` (page), `pc-surface` (cards, sheets), `pc-apricot` (inputs, subtle fills), `pc-line`, `pc-muted`, `pc-taupe`, `pc-solid` (dark chip behind white text). All components use inline styles for dynamic values and Tailwind classes for layout/spacing.

**Icons** (1.5.0): Tabler Icons (`@tabler/icons-react`, bundled, tree-shaken). Use `<Ico name="…" />` from `src/components/icons.tsx` (semantic names → Tabler components, size follows the text, stroke 1.75) or the wrappers in `ui.tsx` (`IconLock`, `IconCheck`, `NavIcon`, …). Data modules carry an `IconName` (`ABSENCE_META`, `EXPENSE_META`, `SOURCE_META`, `REPORT_STYLES`), never an emoji. **No emoji anywhere in `src/`** — `__tests__/noEmoji.test.ts` fails on one. Plain-text output (share text, print windows) has no icons. Visual language: cards (`Card`, 16 px radius, 1 px line, no shadow) for what you tap; static figures stand without their own boxes; no coloured glow shadows or gradients on buttons; labels in sentence case without letter-spacing.

**Never write a raw colour in a component.** Use the tokens: `bg-pc-surface` (not `bg-white`), `text-pc-ink`, or `var(--pc-…)` in inline styles; the accent glow is `rgb(var(--pc-orange-rgb) / 0.4)`. Status colours (`--pc-danger*`, `--pc-ok*`) exist as tokens, and Tailwind's `red/amber/green/blue/gray/emerald` palette classes are re-mapped under `.dark` in styles.css, so `bg-amber-50 text-amber-800` works in both themes. `text-white` stays white (it sits on the accent). Exceptions: the print windows (RecoveryKeySheet, AutomationModal QR signs) and the brown "incheckad" clock gradient keep fixed colours.

### Theme (`src/lib/theme.ts`, ported from Bytefest-app)

- **Light/dark:** `.dark` on `<html>`. Choice in Mer → Utseende: "Följ enheten" (default, follows `prefers-color-scheme` live), "Ljust", "Mörkt". `index.html` runs `THEME_BOOT_SCRIPT` inline before first paint (no flash); `theme.test.ts` keeps the copy equal — after changing the script, paste the new output into index.html. `startThemeSync()` in `main.tsx` follows the device and other tabs. `color-scheme` is set per theme so native time pickers and scrollbars match.
- **Färgtema:** `data-accent` on `<html>` = `hav` / `skog` / `ljung` / `hallon` (absent = orange). Each accent overrides the accent family (`--pc-orange`, `-rgb`, `-deep`, `-end`, `tangerine`, `peach`, `orange-tint/-line/-ink`) for light and for `.dark` in styles.css; the warm neutrals stay. Adding one: a row in `ACCENTS` plus both CSS blocks (the test checks).
- Both are device-local display preferences: never synced, and also used in demo mode (they are not data).

---

## Sync backend (`server/`)

### Overview

A minimal Express + Node.js server. No database — state is stored in a single JSON file (`data.json`). Users are identified by a username paired with a bcrypt-hashed credential; no e-mail or other personal identifiers are stored (a phone number only if the user adds one for SMS recovery).

**Sync is end-to-end encrypted.** The server stores and returns only ciphertext (`{ v: 1, iv, ct }`) and never sees the secret or the encryption key. See "End-to-end encryption" below.

**Zero native dependencies.** All packages are pure JavaScript (`express`, `bcryptjs`, `jsonwebtoken`). This is intentional: native C++ modules (like `better-sqlite3`) fail to compile in Nixpacks/Alpine environments. The crypto is Node's / the browser's built-in Web Crypto.

### Files

| File                                                                  | Purpose                                                                                                                                                                                                       |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server/index.js`                                                     | Express glue: routes, JSON store (atomic temp-file + rename writes; refuses to start on an unparsable `data.json`), SMS/OTP, 60-day cleanup, body-free error handler                                          |
| `server/core.js`                                                      | All account/sync **policy** (register, login, salt, sync GET/PUT, secret change/migration, recovered session). Pure: no express/bcrypt/jwt imports — `index.js` injects them, root vitest imports it directly |
| `server/__tests__/core.test.js`                                       | Policy tests against `core.js` with fake bcrypt/jwt                                                                                                                                                           |
| `server/__tests__/protocol.test.js`                                   | End-to-end: the real client (`src/lib/sync.ts`) against `core.js` through a fake `fetch`, one key store per simulated device                                                                                  |
| `src/lib/crypto.ts`                                                   | Web Crypto only: `deriveKeys`, `encryptState` / `decryptState`, recovery key generate/normalize/format, `unwrapEncKey`                                                                                        |
| `src/lib/keyStore.ts`                                                 | Device key + not-yet-acknowledged recovery key in IndexedDB (`min-tid-sync` / `keys`), with an in-memory fallback                                                                                             |
| `src/lib/sync.ts`                                                     | Client API. Same exported signatures as before encryption; derives keys, encrypts, decrypts, migrates and re-keys internally                                                                                  |
| `src/components/SyncModal.tsx`, `src/components/RecoveryKeySheet.tsx` | Sync setup / restore / re-login / SMS recovery UI; the one-time recovery-key sheet                                                                                                                            |
| `server/package.json`                                                 | Server dependencies                                                                                                                                                                                           |
| `server/package-lock.json`                                            | **Must be committed.** Required for `npm ci` in Docker/Nixpacks. If missing, builds fail with `EUSAGE`. Regenerate with `npm run server:install`.                                                             |
| `server/data.json`                                                    | Runtime data file — gitignored, created automatically on first write                                                                                                                                          |

### Data model

```
data.json = {
  users: {
    "<username_lower>": {
      id:             "<uuid>",
      username:       "<original-case username>",
      secretHash:     "<bcrypt(authKey)>",   // legacy accounts: bcrypt(secret)
      encrypted:      true,                  // absent on legacy (pre-encryption) accounts
      salt:           "<base64, 16 bytes>",  // PBKDF2 salt; also identifies the current key
      state:          { v: 1, iv, ct } | null, // legacy accounts: plaintext StorageShape | null
      stateUpdatedAt: <ms>,                  // revision marker — strictly increasing, bumped on every state write
      recovery:       { v: 1, wrappedKey, updatedAt } | null, // AES-KW(encKey) under the recovery key
      phone?:         "+46…",               // only if added for SMS recovery
      createdAt:      <ms>,
      lastActivity:   <ms>
    }
  }
}
```

- The map key is the lowercased username, enforcing case-insensitive uniqueness (`carl` blocks another `carl` but `carl2` is fine).
- `lastActivity` is updated on every login, SMS recovery, secret change and `PUT /api/sync`.
- Usernames must match `^[a-zA-Z0-9_-]{3,20}$`. Validation lives in both server (`isValidUsername` in `server/core.js`) and client (regex in `SyncModal.tsx` + `Onboarding.tsx`).
- Invariants enforced in `core.js`: an encrypted account only ever holds an envelope (or null); a legacy account never holds an envelope (an old client would adopt it as its state and wipe its data); no `await` sits between reading a record and writing it back.

### End-to-end encryption

```
secret ──PBKDF2-SHA256, 600 000 iterations, per-account salt──► master
master ──HKDF "min-tid/v1/auth"──► authKey   32 bytes, sent base64, server bcrypts it
master ──HKDF "min-tid/v1/enc" ──► encKey    AES-GCM-256, non-extractable, IndexedDB only
state  ──AES-GCM(encKey, fresh 12-byte IV, AAD "min-tid/v1/state")──► { v: 1, iv, ct }
recovery key (24 Crockford base32 = 120 bits) ──HKDF──► AES-KW key ──wraps──► encKey
```

- **Salt.** `GET /api/auth/salt?username=` returns the account's salt, or a fresh random salt for an unused name (which `register` then commits and returns). For a legacy account it returns `encrypted: false` plus a fresh salt for the migration.
- **Protocol marker.** Encrypting clients send `X-Sync-Protocol: 2` on every request. Requests without it are pre-encryption builds: on an encrypted account they get **409 `NEEDS_UPDATE`** ("Uppdatera appen…") and never see or overwrite ciphertext. Legacy accounts keep working for them until migrated. Old clients can no longer register.
- **Key id.** The salt identifies the key. `PUT /api/sync` sends `{ state: envelope, salt }`; a salt that is not the account's current one gets **409 `KEY_CHANGED`**, and `syncPull` compares the returned salt before decrypting. That is what stops a device still on an old secret from overwriting data with ciphertext nobody else can read.
- **Extractability.** `wrapKey` needs an extractable key, but the stored encKey must not be. `deriveKeys` keeps the (non-extractable) HKDF base key in a closure; `wrapEncKey(recoveryKey)` derives a short-lived extractable twin, wraps it inside Web Crypto and drops it. Raw key bytes never enter JS memory. The recovery KEK is never stored.
- **Migration (legacy account).** `syncLogin` sees `encrypted: false`, logs in once with the raw secret, derives keys, mints a recovery key and calls `PUT /api/auth/secret { authKey, salt, state: envelope, recovery, baseRev }` — **one atomic write** replaces the hash, sets `encrypted`, stores the envelope (deleting the plaintext) and the wrapped key. `baseRev` must equal `stateUpdatedAt` or the server answers 409 `CONFLICT`; the client re-reads and retries (an old client may push mid-migration).
- **Secret change** (`syncChangeSecret`): pull + decrypt with the device key, derive a new key from a new salt, re-encrypt, mint a **new** recovery key (the old one stops working — the device cannot re-wrap without the recovery key, and the stored encKey is non-extractable), same atomic `PUT /api/auth/secret`. Other devices then get `KEY_CHANGED` until they log in with the new secret.
- **SMS recovery** restores the account (a token), not the data. `syncRecoverConfirm` → `syncRecoverUnlock(recoveryKey)` (unwraps the old encKey, decrypts in memory) → `syncRecoverComplete(newSecret)` re-keys under a new secret. Without the recovery key, `syncRecoverComplete` refuses (`RECOVERY_KEY_REQUIRED`) unless the user explicitly chose `discardCloudData` ("Börja om"), which sends `discardState: true`; the server never drops an existing state without that flag. Nothing silently leaves undecryptable ciphertext behind.
- **Recovery key display.** Every flow that mints one stores it as "pending" in IndexedDB (tagged with the salt) before the request; `RecoveryKeySheet` shows it while it matches the device key's salt, with "Skriv ut / kopiera" and a required checkbox, and deletes it on "Klar". `SyncModal` keeps the sheet mounted even while closed, so a key minted from Settings (secret change) or a restore pops up too; onboarding mounts it on the step after "Skapa konto".
- **Device without a key** (token from a pre-encryption build, or IndexedDB cleared): `syncPush` / `syncPull` throw `SyncApiError` 401 `NO_KEY` before any request. Nothing local is touched.
- `sync.ts` runs every key-touching operation through one queue, so a push never encrypts with a key a concurrent secret change is about to retire. Test hook: `__setSyncTestHooks({ keyStore, iterations })` (production never calls it; a test pins the 600 000 default).

**Threat model.** The server (or a stolen `data.json`) sees usernames, timestamps, sizes, phone numbers, bcrypt(authKey), salts, wrapped keys and ciphertext — enough for an offline guess at PBKDF2-600k cost per guess, so a weak 6-character secret is the weakest link. It cannot read or undetectably alter data (AES-GCM). A stolen 30-day token lets an attacker overwrite or re-key the account (as before) but not read it.

### 60-day inactivity cleanup

`cleanupInactive()` in `server/index.js`:

- Runs on server startup and every 24 hours via `setInterval`.
- Deletes any user whose `lastActivity` is older than `60 * 24 * 60 * 60 * 1000` ms.
- Logs `Cleaned up N inactive account(s).` when it removes anything.

### API endpoints

| Method | Path                        | Auth       | Description                                                                                                                                                                                                       |
| ------ | --------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/api/auth/salt?username=`  | none       | `{ salt, encrypted }` — see "End-to-end encryption"                                                                                                                                                               |
| POST   | `/api/auth/register`        | none       | `{ username, authKey, salt, recovery: { v: 1, wrappedKey } }` → `{ userId, token, salt }`. 409 if taken; 409 `NEEDS_UPDATE` for a raw `secret`                                                                    |
| POST   | `/api/auth/login`           | none       | `{ username, authKey }` (legacy accounts: `{ username, secret }`) → `{ userId, username, token, state, updatedAt, encrypted, salt? }`. Raw secret on an encrypted account → 409 (`NEEDS_UPDATE` / `USE_AUTH_KEY`) |
| GET    | `/api/sync`                 | Bearer JWT | `{ state, updatedAt, encrypted, salt? }`; the envelope is returned untouched, and only to protocol-2 clients (else 409 `NEEDS_UPDATE`)                                                                            |
| PUT    | `/api/sync`                 | Bearer JWT | Encrypted: `{ state: { v, iv, ct }, salt }` only (409 `KEY_CHANGED` on a stale salt, 400 on a malformed envelope). Legacy: `{ state }` from old clients only. → `{ ok, updatedAt }`                               |
| PUT    | `/api/auth/secret`          | Bearer JWT | `{ authKey, salt, state, recovery, baseRev, discardState? }` → atomic migration / secret change / post-SMS reset; 409 `CONFLICT` on a stale `baseRev`. Legacy accounts also accept `{ newSecret }`                |
| POST   | `/api/auth/recover/confirm` | SMS code   | → `{ userId, username, token, state, updatedAt, encrypted, salt?, recovery? }`; encrypted account + old client → 409                                                                                              |
| DELETE | `/api/account`              | Bearer JWT | Delete user record                                                                                                                                                                                                |

Phone endpoints (`/api/auth/phone`, `/phone/verify`, `/recover/request`) are unchanged. Login errors are deliberately ambiguous ("Fel användarnamn eller synk-kod") and an unknown username costs a bcrypt compare like a known one. Registration does reveal that a name is taken (by design — you need to know to pick another).

### Security hardening (1.2.1, `server/security.js`)

Hardening to a higher security standard: least privilege, no third-party requests, strict headers and brute-force limits. Tests in `server/__tests__/security.test.js`.

- **Headers on every response** (`securityHeaders`, set in `index.js`): Content-Security-Policy, HSTS (production only), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, COOP/CORP same-origin; `x-powered-by` off. The CSP (`buildCsp`) allows only our own origin. The one inline script (the theme boot script in `index.html`) is allowed by its sha256, computed from `dist/index.html` at startup (`inlineScriptHashes`), so changing `THEME_BOOT_SCRIPT` needs no CSP edit. Styles keep `'unsafe-inline'` (style attributes and components' `<style>` blocks). **Never load anything from another origin** — no CDN, no Google Fonts: the CSP blocks it, and it leaks users' IP addresses to a third party. Fonts come from `@fontsource-variable/familjen-grotesk` (imported in `main.tsx`, family "Familjen Grotesk Variable", weights 400–700, tabular digits by default).
- **Login limiter** (`createAttemptLimiter`, in memory): `POST /api/auth/login` → 429 + `Retry-After` after 5 failed logins per username or 30 per IP within 15 min, locked for 15 min; a success clears the username. `req.ip` comes from `TRUST_PROXY` (proxy hops, default 1 in production).
- **SMS codes** die after `OTP_MAX_WRONG` (5) wrong tries (`verifyOtp` in `index.js`).
- **Non-root container**: `server/docker-entrypoint.sh` chowns the data directory (`/app/data`, `RAILWAY_VOLUME_MOUNT_PATH`, `dirname DATA_PATH`) to `node` and `exec setpriv`s to it, because mounted volumes are root-owned.
- **Support address**: `SUPPORT_EMAIL` in `syncDiagnostics.ts` = `VITE_SUPPORT_EMAIL` at build time, else the developer's.

### Access gate (1.5.10, `server/accessGate.js`)

Optional "walled garden" for a server that should not be open to anyone with the address (Railway has no IP allowlist). **Off unless `ACCESS_PASSWORD` is set**; then `index.js` mounts it right after the security headers, before the static files and every route:

- Without a valid cookie: the app and its files get a small password page (401, plain HTML + form, no script, so the CSP needs no change); `/api/*` gets **401 `ACCESS_REQUIRED`**, which `explainSyncError` turns into "Appen är låst igen – ladda om sidan" (not a sync re-login). `PUBLIC_PATHS` stay open: `/manifest.webmanifest`, the icons (browsers fetch them without cookies) and `/api/health` (now also `access: "locked" | "open"`).
- `POST /__access` (form-encoded, 4 kB) checks the password in constant time and sets `mt_access` = `v1.<expiry>.<HMAC>` (HttpOnly, SameSite=Lax, Secure in production, `ACCESS_DAYS`). The HMAC key mixes `JWT_SECRET` and the password, so changing either signs every device out. It redirects to `next` — same-origin paths only (`safeNext`), so a QR/NFC link `?action=in` survives the detour. `GET /__access/logout` clears the cookie.
- Brute force: `createEscalatingLimiter` per client IP (`req.ip`, see `TRUST_PROXY`): 3 wrong tries → locked 10 min, then 30 min, 1 h, 2 h, 4 h, 8 h, 24 h; a success or 24 h without a wrong try starts over. Even the right password is refused while locked. In memory (a restart clears it). Per IP only: a global lock would let anyone lock the owner out.
- It is an extra door, not the data's protection: synced data stays end-to-end encrypted and every account still needs its own sync code. The password is never logged. Tests: `server/__tests__/accessGate.test.js`.

**Never log request bodies** — they carry auth keys, ciphertext and phone numbers. `core.js` has no logging at all; `index.js` replaces Express's default error handler (which would print a JSON parse error including a body excerpt) and logs only method, path and error name for 5xx. The one remaining log of user data is the dev-only SMS fallback (`[sms] … would send to <phone>: <code>` when 46elks credentials are missing).

### Environment variables

All of them are documented in `.env.example`. Resolution lives in `server/config.js`
(pure, tested in `server/__tests__/config.test.js`).

| Variable                                        | Default                                                                   | Description                                                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `JWT_SECRET`                                    | dev default (development only)                                            | **Required in production**, ≥ 32 chars. The server exits on start if it is missing or a known placeholder. |
| `NODE_ENV`                                      | —                                                                         | `production` serves `dist/` and enforces `JWT_SECRET`                                                      |
| `PORT`                                          | `3001` (dev) / `3000` (prod)                                              | Port the server listens on                                                                                 |
| `DATA_PATH`                                     | `$RAILWAY_VOLUME_MOUNT_PATH/data.json`, else `/app/data/data.json` (prod) | The JSON store. **There is no database** — this file must be on a persistent disk.                         |
| `DATA_PERSISTENT`                               | —                                                                         | `1` = the data disk survives restarts outside Railway (docker-compose bind mount)                          |
| `RAILWAY_VOLUME_MOUNT_PATH`                     | set by Railway                                                            | Present only when a volume is attached; the server stores `data.json` there                                |
| `ELKS_API_USERNAME` / `_PASSWORD` / `ELKS_FROM` | —                                                                         | SMS recovery via 46elks; without them the code is logged (dev only)                                        |
| `TRUST_PROXY`                                   | `1` (production) / `0`                                                    | Proxy hops in front of the server, so the login limiter sees the client IP                                 |
| `VITE_SUPPORT_EMAIL` (build time)               | developer's address                                                       | Where "Skicka fellogg" is mailed                                                                           |
| `ACCESS_PASSWORD`                               | — (app open)                                                              | Optional password in front of the whole app, ≥ 8 chars (else the server exits). See "Access gate"          |
| `ACCESS_DAYS`                                   | `90`                                                                      | How long the access cookie lasts (1–400 days)                                                              |

**Storage check.** `GET /api/health` (no auth) → `{ ok, version, storage }` where `storage` is
`persistent` / `ephemeral` / `unknown`. On Railway without a volume the server logs
`[config] VARNING: … ALLA KONTON FÖRSVINNER VID NÄSTA DEPLOY` and reports `ephemeral`; the app's
debug panel (Felsökningsläge) shows it. That exact situation — every redeploy wiping data.json
while phones kept valid tokens — is what produced `404 Användare inte hittad` on the first
Railway test.

### How sync works in `PunchClock.tsx`

Sync is **two-way**: pull on open/foreground, debounced push on change. (Up to beta.10 it
only ever pushed, so whichever device you opened last silently overwrote the other one's day.)

State lives in refs so timers and event listeners never act on a stale closure:

| Ref               | Meaning                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `syncRevRef`      | Last server revision seen (`updatedAt`, mirrored in `localStorage["sync_rev"]`)                                                |
| `dirtyRef`        | Local edits the server hasn't acknowledged (mirrored in `localStorage["sync_dirty"]`, so it survives a reload/offline session) |
| `hydratedRef`     | We have read the server at least once this session                                                                             |
| `suppressPushRef` | The next save-effect run comes from applying server data, not from the user                                                    |
| `stateRef`        | Latest `SyncState` payload                                                                                                     |

**Conflicts.** `PUT /api/sync` carries `baseRev`; a stale one gets **409 `CONFLICT`** and the client pulls,
merges and pushes again (requests without `baseRev` are older builds and are let through). The merge is
three-way (`src/lib/merge.ts`) against `localStorage["sync_base"]`, the last state both sides agreed on: the
side that changed an entry wins, deletions included, and a checked-out session beats the same one still open.
The union merge (`mergeSyncState`) is only the fallback when there is no base. Only a real edit marks the
device dirty; the save run on app start does not.

**Overlapping sessions** (`src/lib/overlap.ts`) are counted once, refused in `SessionModal`, warned about on
check-out and listed under "Att åtgärda".

**Friskvård** (`friskvardMinPerWeek`, Mer → Friskvård) fills time missing on days with sessions or an
adjustment, earliest day of the week first. It never gives plus flex, also for a `friskard` absence entry.

**Pull** (`pullNow`) runs on mount with a token, on `visibilitychange`/`focus`/`online`, and from
the "Hämta nu" button in settings:

1. `syncPull` → `GET /api/sync`, decrypted inside `sync.ts` → `{ state, updatedAt }`
   (`syncPush` likewise encrypts; PunchClock never sees ciphertext).
2. `state === null` → the account has never been written; this device seeds it (`pushSoon(0)`).
3. `updatedAt === syncRevRef` → nothing new; only a queued dirty push is sent.
4. Otherwise, if the device is **clean** → adopt the server state wholesale (so deletions made on
   the other device propagate). If it is **dirty** → `mergeSyncState()`: union `sessions` /
   `absences` / `expenses` by `id` (local wins on a collision), local scalars win, earliest
   `trackingStartDate` wins — then the save effect pushes the union back.

**Push** (`pushSoon` → `pushNow`, 3 s debounce) is gated on `hydratedRef`: a device never
overwrites the server before it has read it. Edits made while offline stay `dirty` and go up on the
next successful pull. A `pagehide` listener flushes a pending push.

`syncStatus` (`"idle" | "syncing" | "pulling" | "ok" | "error"`) plus `syncError` drive the status
card in `SettingsModal` and the "Synk och säkerhet" sheet in Mer.

**Key invariants:**

- `onboardingDone` is never synced — it is always set to `true` on the local device after any onboarding path completes.
- Persisted state is read **synchronously** into `useState` initializers via `load()` (a `bootRef`), not in an effect. Loading in an effect let the save effect fire once with empty defaults first.
- Restore paths (`SyncModal`, onboarding login/restore) call `adoptRestoredState()`, which sets the revision, clears `dirty`, and replaces local state. If the server has **no** state, the UI now says so instead of silently keeping the local data.
- "Koppla från här" drops the local token **and the device key** (`syncForgetDeviceKey()`). Deleting the account is a separate, explicitly confirmed action ("Radera synk-konto").

### Surfacing sync failures

A silently broken sync is the one failure a user cannot discover on their own — the
app keeps working offline, so nothing looks wrong until weeks of hours are missing on
the other device. The motivating case: a corporate WiFi serves the static app fine but
its proxy answers **403 on `/api`**.

- `SyncApiError` (`src/lib/sync.ts`) carries `status` / `path` / `method` and an optional
  `code`. `status === 0` means the request never got a response (offline, DNS/TLS, captive
  portal, filtering) — `fetch` only rejects in that case. Encryption adds three statuses a
  proxy never produces: **401 `NO_KEY`** (token but no key on this device), **409
  `KEY_CHANGED`** (secret changed elsewhere), **422 `DECRYPT_FAILED`** (cloud copy won't decrypt).
- `src/lib/syncDiagnostics.ts` owns everything user-facing about a failure:
  `explainSyncError()` maps a `SyncFailure` to `{ headline, cause, fixes[], networkBlocked, relogin }`
  in plain Swedish (403/407/451/0 → "byt nät"; 401/409/422 → logga in igen, `relogin: true`;
  405 → deploy pågår; 5xx → serverfel), a rolling 10-entry log in `localStorage["sync_error_log"]`, and
  `buildSyncReportMailto()` which composes the felanmälan to `SUPPORT_EMAIL` (`VITE_SUPPORT_EMAIL`, default `christian@krut.it`)
  (subject `mintid sync error kl HH:MM`). **The report never includes the JWT or the secret.**
- `PunchClock.noteSyncFailure()` is the single funnel: every failed pull/push records the
  failure, appends to the log, and sets `syncStatus = "error"`. `clearSyncFailure()` runs on
  every success.
- `<SyncErrorBanner>` renders red between `<header>` and `<main>` (both `shrink-0`, so it
  stays visible on every tab and never scrolls away). Dismissal is keyed to
  `syncFailure.at` — hiding one failure, not all future ones.
- "Läs mer och åtgärda" opens `SettingsModal` with `openSyncHelp`, which expands the
  troubleshooting panel and scrolls `#sync-help` into view. The panel holds the cause, the
  numbered fixes, a reassurance line driven by the `dirty` flag, "Försök igen" (`onPullNow`)
  and "Skicka fellogg" (the mailto).
- When `relogin` is true the panel also shows **"Logga in igen"** (`onSetupSync`). It opens
  `SyncModal` while a token is still set, which puts it in re-login mode: the username is
  fixed to `sync_username`, and success goes through `onToken` (not `onRestore`), so
  `handleSyncToken` marks the device dirty and the next pull **merges** local edits into
  the cloud copy instead of replacing them. ("Koppla från" + "Återställ" would replace.)

### Debugging 405 errors

A 405 from `Allow: GET, HEAD` always means a static file server (Caddy or nginx) is handling the request instead of Express. Common causes:

1. **Build failed, old container still running.** Check deployment logs for errors. Most common failure: `npm ci` in `server/` fails with `EUSAGE` because `server/package-lock.json` is missing. Fix: run `npm run server:install` locally, commit `server/package-lock.json`, redeploy.
2. **Coolify switched back to Nixpacks.** Verify the build pack is set to "Dockerfile" in Coolify → app settings. The `nixpacks.toml` in the repo overrides Caddy if Nixpacks is used, but Dockerfile mode is preferred.
3. **`NODE_ENV` not set to `production`.** Without it, Express does not serve static files and the SPA catch-all is not registered — but this would cause 404, not 405.

---

## Deployment

### Railway

1. New service from the GitHub repo (branch `omtag/v1` for testing). The `Dockerfile` is used.
2. **Volume**: add a Volume to the service with mount path `/app/data`. Without it every deploy
   starts with no accounts.
3. **Variables**: `JWT_SECRET` = a long random string (`openssl rand -base64 48`). Optional: the
   46elks SMS variables.
4. Deploy, then check the deploy log for `lagring persistent` (or open `/api/health`).

Config-as-code (`railway.json`) is deprecated by Railway and cannot create or require volumes,
so this repo has none — the server's startup check is the guard instead.

### Production (Coolify / Docker)

The `Dockerfile` builds the frontend and packages the Express server into a single `node:22-slim` image. The Express server serves both the static `dist/` files and the `/api` routes on port `3000`.

```bash
# Via docker-compose (local production test)
docker compose up --build
# → http://localhost
```

`docker-compose.yml` uses:

- `expose: "3000"` (no host port binding) — Coolify's reverse proxy already owns port 80, so binding `80:3000` fails with `port is already allocated`. If you want to run outside Coolify, pass `-p 80:3000` to `docker run`.
- A bind mount `./data:/app/data` so the JSON store is on the host filesystem (gitignored via `data/`) and easy to back up.

In Coolify:

- Build pack: **Dockerfile** (preferred). If Nixpacks is selected instead, the `nixpacks.toml` in the repo overrides Caddy with `node server/index.js`.
- Persistent volume: `/app/data`
- Environment variable: `JWT_SECRET=<long random string>`

### Development

```bash
# Terminal 1
npm run dev            # Vite on :5000, proxies /api → localhost:3001

# Terminal 2 (first time: npm run server:install)
npm run server:dev     # Express on :3001
```

The Vite proxy (`server.proxy` in `vite.config.ts`) forwards all `/api` requests to the backend automatically — no CORS configuration needed.

---

## Versioning

This project follows semver. 1.0.0 shipped the omtag rework; the `-beta.N` suffixes (beta.1–beta.12) belong to the past.

- Source of truth: root `package.json` `version` field.
- `server/package.json` must be bumped in lockstep.
- `vite.config.ts` reads `package.json` and exposes the version as the `__APP_VERSION__` global; `src/env.d.ts` declares the type.
- The version is rendered in Mer → Om appen (`views/More.tsx`, with "Nytt i versionen" from `src/lib/releaseNotes.ts`) and in the footer of `SettingsModal.tsx` as `min-tid v{__APP_VERSION__}`.

### Policy

**Post-1.0 (we are here):** standard semver.

- `1.0.1` — backwards-compatible bug fixes
- `1.1.0` — backwards-compatible new features
- `2.0.0` — breaking change (storage shape, sync API/protocol, etc.). `load()` must keep migrating every older stored shape, and the sync protocol marker (`X-Sync-Protocol`) keeps older clients from corrupting encrypted data.

(Before 1.0 every shipped batch was the next `1.0.0-beta.N`.)

### When to bump

Bump (and add a `CHANGELOG.md` section) whenever you ship anything user-visible — a feature, a UI tweak, a bug fix, a behavioural change. Not for pure internal refactors that have no observable effect, but err on the side of bumping. Traceability matters more than version-number frugality.

### How to bump

1. Edit `package.json` and `server/package.json` to the new version (lockstep).
2. In `CHANGELOG.md`: move whatever is under `[Unreleased]` into a new `[X.Y.Z] — YYYY-MM-DD` section just above the previous release. Leave a fresh `_Nothing yet._` under `[Unreleased]`. Add the link at the bottom.
3. Add the version to `RELEASE_NOTES` in `src/lib/releaseNotes.ts` (first in the list, same date): one to three short lines in plain Swedish about what is new or changed for the user. Mer → Om appen shows them under "Nytt i versionen" with a link to the full changelog (`CHANGELOG_URL`, `main`). `releaseNotes.test.ts` fails if the version or a stable CHANGELOG section from 1.0.0 lacks an entry.
4. **User guide.** Update `docs/guide/index.html` for what changed (text, and a new section if there is a new feature), refresh the images with `npm run guide:shots` (needs `npm i --no-save playwright`; if the app's look changed, commit the new PNGs) and set its `guide-reviewed` meta to the new version. `guide.test.ts` fails until you have.
5. `npm run build` to confirm Vite injects the new value.
6. Commit (`package.json`, `server/package.json`, `CHANGELOG.md`, `releaseNotes.ts`, the guide and its images, plus the actual change). Push. The guide workflow publishes it.
7. If publishing a GitHub release: tag `vX.Y.Z` and the changelog links resolve.

### When work is in flight

Smaller in-progress changes can land under `[Unreleased]` in the changelog without a version bump. When the next deploy goes out, roll `[Unreleased]` into the new version number. Don't ship to users without bumping.

---

## User guide (`docs/guide/`, GitHub Pages)

A Swedish user manual, one static page (`docs/guide/index.html`, no framework) with screenshots in `docs/guide/img/`. It is part of every user-visible change (see "How to bump", step 4).

- **Screenshots** (`scripts/guide-shots.mjs`, `npm run guide:shots`): builds the app, serves `dist/`, drives Chromium (Playwright, installed with `--no-save`, never a dependency) through demo mode (`?demo=1`) with the clock pinned to Wed 2026-03-18 10:20 and `Europe/Stockholm`, and writes the PNGs. Onboarding shots use a fresh visitor with no demo. Stable output: only a change in the app changes the images. To add one, add a `shot(page, "name")` there and a `<figure>` in the page.
- **Site** (`scripts/build-guide.mjs`, `npm run guide:build`): copies the page and images to `_site/` and fills `__APP_NAME__` (`VITE_APP_NAME`, default min-tid) and `__APP_VERSION__`, so a derived product publishes its own manual with no code change.
- **Publishing** (`.github/workflows/guide.yml`): on a push to `test` or `main` that touches `src/`, the guide or its scripts, it regenerates the screenshots, builds the site and deploys to GitHub Pages. One-time: Settings → Pages → Source "GitHub Actions".
- **Freshness**: `<meta name="guide-reviewed">` must equal the `package.json` version (`__tests__/guide.test.ts`, which also checks that every referenced image exists and the table of contents resolves). Write the guide for the user, in plain Swedish, and keep it true to the app's real button names.

---

## Framtida riktning: admin + schemaläggning (separat app)

**Status: bara plan. Ingenting av det här är byggt, och det ska inte byggas in i min-tid.**

Nästa steg är en **arbetsgivarsida** — en admin som ser flera anställdas tid och lägger ut
scheman centralt. Den bryter mot i stort sett varje antagande den här appen vilar på och
blir därför en egen app i ett eget (privat) repo, forkat härifrån för att återanvända
UI-språket och tidslogiken.

### Varför det inte kan bo här

| min-tid idag                                      | Vad admin kräver                                                 |
| ------------------------------------------------- | ---------------------------------------------------------------- |
| Ett konto = en person = ett JSON-blob             | Relationer: organisation → avdelning → anställd → pass           |
| Användarnamn + delad hemlighet, ingen identitet   | Riktig identitet: inbjudan, e-post/BankID, sessioner, utloggning |
| Ingen auktorisation — har du token äger du datan  | Roller (anställd / chef / löneadmin) och per-post-behörighet     |
| `data.json`, hela state skrivs om vid varje PUT   | Databas med per-entitet-skrivningar, historik och audit          |
| Schemat är lokalt och personligt (`WeekSchedule`) | Scheman läggs ut centralt, anställd ser och avviker mot dem      |
| Offline-först, enheten äger sanningen             | Servern äger sanningen, klienten är en vy                        |

Att lägga admin ovanpå dagens JSON-store skulle betyda att en token ger läsning av
andras tid. Det är en säkerhetsmodell, inte en refaktorering — därför nytt repo.

### Vad som bör återanvändas

- **`src/lib/schedule.ts`** — `DayConfig`, `netDayMin`, `weeklyNetMin` och lunchkonventionen
  gäller oförändrat. Flyttas till delad kod (eller kopieras och hålls i synk).
- **Flexberäkningen** i `src/lib/flex.ts` (`computeFlexMinutes` + hjälparna) — reglerna för
  norm, frånvaro och flexuttag är samma på arbetsgivarsidan.
- **Designspråket** (`pc-*`-tokens, bottom sheets, banners) så de två apparna hör ihop.
- **`buildShareText` / `buildCsvExport`** — rapportformatet chefen ska godkänna är samma
  som den anställde redan skickar.

### Vad min-tid får för roll

Klienten kan i princip vara oförändrad — den är redan offline-först och pratar med servern
genom ett tunt lager (`src/lib/sync.ts`). Byter man endpoint och auth där kan samma app
peka på det nya backendet, med tillägget att scheman kan komma _utifrån_ (serverns schema
blir grunden, `scheduleExceptions` blir avvikelser mot den). Gaffla inte frontend i onödan.

### Öppna frågor att ta ställning till innan bygget

1. Behåller anställda sina egna konton (personlig app, delar frivilligt) eller ägs kontot av
   arbetsgivaren? Det avgör hela integritets- och GDPR-hållningen.
2. Godkännandeflöde: attesterar chefen tid i efterhand, eller är utlagt schema sanningen som
   den anställde avviker från?
3. Vad händer med data när en anställning tar slut? (Dagens svar: 60-dagarsstädning av
   inaktiva konton — det håller inte för en arbetsgivare med bevarandekrav.)
