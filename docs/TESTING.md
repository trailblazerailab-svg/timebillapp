# Testing

## Strategy

| Layer | Tool | What it protects |
|---|---|---|
| Unit | Vitest | Pure logic: duration, money rounding, Pomodoro schedule, timer and pause math, time zone periods, web helpers |
| API | Vitest with Fastify `inject` and an in-memory SQLite database, fixed clock | Routes, validation, error format, billing rules, report totals, invoice atomicity |
| Component | Vitest, jsdom, Testing Library, mocked `fetch` | Screens, the ComboBox, entry ranges and PWA registration behave as the spec describes |
| End to end | Playwright (spec item 28) in `e2e/` | Full flows in a real browser against a real server: timer, manual entry, reports, invoicing, layout and print, backup, PWA and overlap rules |

The priorities from PLAN.md: duration with Pomodoro breaks; rate snapshot and invoice atomicity including double submit; report totals against known data; timer recovery and pause timestamps.

## How to run

From the repo root (Node 26):

| Command | Runs |
|---|---|
| `npm test` | Vitest in `shared`, `server` and `web` (shared has no tests yet) |
| `npm run test -w server` | Server suites only |
| `npm run test -w web` | Web suites only |
| `npm run test:e2e` | Builds the web app, then runs the Playwright suite in `e2e/` (49 tests) |
| `npm run typecheck` | `tsc` for shared, server and web |
| `npm run build` | Type-checks the web app and builds it |

Server tests use `:memory:` databases and an injected clock, so they need no running server, files or network.

## Server suites (59 tests)

`server/test/logic.test.ts` (19): duration with and without breaks, overlapping segments, zero for bad ranges; money rounding; Pomodoro block schedule, last-block clipping, phase lookup, break materialisation; active time with closed and open pauses; finished and remaining; break spans split around pauses; periods (Monday weeks, months, leap February, year-end labels, local midnight in a zone, DST, bad input).

`server/test/api.test.ts` (21): config; error format for unknown routes and bad ids; database export; names created on write and case-insensitive matching; same task name under different parents; rate stored on the task and filled for existing tasks; rate required for billable; non-billable earns nothing; `PATCH /tasks`; manual entry create, list, update, delete; time validation; filters by range and client; timer lifecycle (none initially, simple timer, second timer rejected, Pomodoro with pause and resume producing break and pause segments, stop mid-break, stop while paused, discard, restart persistence, empty JSON body on action routes).

`server/test/billing.test.ts` (14): report totals against hand calculation (client, project, task), `includeTasks` and project filter, monthly view, grouping by local date in a zone, query validation; invoice preview changes nothing; second identical call returns `NOTHING_TO_INVOICE`; concurrent double submit yields one invoice; a mid-transaction failure leaves nothing billed; project, client and period scoping; a rate change after invoicing leaves invoices and billed amounts unchanged; status filter; billed entries cannot be edited or deleted and the billable flag is locked; the seed script's data set loads and totals match.

`server/test/overlap.test.ts` (5): an overlapping create returns 409 `CONFLICT` naming the clashing entry; adjacent (touching) entries are allowed; an overlapping update is rejected but an entry can be updated against itself; billed entries still block; stopping a timer saves an overlapping entry anyway.

## Web suites (79 tests)

- `src/lib/lib.test.ts` (23): money, hours and clock formatting; period navigation (weeks by 7 days, months keeping the day-of-month clamped to the month length, today when landing in the current month, Weekly after paging months); round-tripping dates; Pomodoro segment preview; local countdown (running, paused, finished, phase rollover, open-ended); entry form math and validation; filter checkbox state; lookup narrowing; report query string.
- `src/lib/entryRange.test.ts` (2): the `from` bound for each Entries range (All time sends none) and the empty-state wording.
- `src/lib/pwa.test.ts` (4): the service worker registers `/sw.js` at scope `/` in production only; nothing happens in development or without service worker support; a failed registration is swallowed.
- `src/lib/swFile.test.ts` (3): reads `web/public/sw.js` and the manifest as files: `/api` requests are left to the network, an offline fallback message exists, and the manifest has the required fields and glacier colours.
- `src/App.test.tsx` (3): hash route parsing; header, nav and switching to manual entry; the footer Download backup link and its explanation.
- `src/components/ComboBox.test.tsx` (11): combobox semantics, picking, filtering while typing, new-value hint and add row, no hint for existing values, keeping free text, empty message, keyboard use; the popup closes on Tab, when focus moves away, and after Enter (including when only the hint is showing).
- `src/screens/TimerScreen.test.tsx` (8): restore a running timer and tick, idle form with Pomodoro preview, validation, start request, pause and resume, finished state, stop and save, periodic re-sync.
- `src/screens/ManualScreen.test.tsx` (8): live duration and amount, rate field hidden when non-billable, validation without server calls, existing task fills rate, narrowed lists, save and lookup refresh, server error message, and a 409 `CONFLICT` overlap message shown next to the time fields instead of the generic banner.
- `src/screens/EntriesScreen.test.tsx` (7): billed entries read-only with a badge, delete after confirmation, edit via PATCH, the overlap message in the edit form on 409; range selector defaults to 60 days and queries with the matching `from`, refetches per range (All time sends no `from`), and Load more pages a long list.
- `src/screens/ReportScreen.test.tsx` (10): cards, rows and per-client billing state; Weekly after paging months shows the week of the same day and today's week back in the current month; request parameters and refetch on changes; partly ticked client checkbox, Select all and Clear; task detail and non-billable marking; filters sheet and print; invoice preview, confirm and link; invoice failure message; error banner and empty states.

## End-to-end (49 tests)

Playwright in `e2e/tests/` runs the real built app against a real server and a throwaway database (`e2e/test-server.ts` adds a test-only `POST /__e2e/reset?seed=1`). It uses system Edge (or Chrome if Edge is missing), one worker, UTC unless a test sets a zone. `npm run test:e2e` builds the web app first.

- `timer.spec.ts` (8): start, tick, pause, resume, stop and save; open-ended stopwatch; Pomodoro preview and its validation; timer field validation; reload restores a running and a paused timer; discard saves nothing; the client Pomodoro phases mirror the server (work, then break; this test takes about two minutes).
- `manual.spec.ts` (5): free-typed names are saved and appear in narrowed dropdowns; an existing task name in any case fills its rate and the entry appears in Entries; validation errors; non-billable entry needs no rate; in New York time, inputs are local and stored as UTC.
- `report.spec.ts` (8): seeded week numbers; month view and previous/next; client checkbox, Clear and Select all; partly ticked client checkbox; status filter and task detail; `projects` as repeated and comma-separated query params; week boundaries in a zone (API); Auckland time navigation.
- `invoice.spec.ts` (6): preview, create, entries become billed and report amounts change; a second attempt has nothing to invoice (UI and API 409); double click makes one invoice; a later rate edit leaves the invoice and billed amount unchanged; billed entries cannot be edited or deleted; unbilled entries can be edited and deleted from Entries.
- `layout.spec.ts` (5): the print stylesheet hides navigation, filters and controls; Print calls `window.print`; phone width 390 (filters sheet, no horizontal overflow); desktop 1280 (filters beside the report); tap targets are at least 44px.
- `polish.spec.ts` (15): combo box popups (a new task name opens no popup; a matching list closes on Tab, Enter and click away; client and project fields behave the same; the timer screen's toggle after the task field is reachable); Weekly after paging months; Entries range selector reaches older entries; Download backup link downloads `timebill-backup-*.db`; manifest, icons and head tags are served; the service worker registers, caches the shell and never caches `/api`; offline, the shell loads from the cache and API errors are explained; the overlap message on the Manual screen and in the Entries edit form; light and dark screenshots (2 tests); print stays light in a dark scheme.
- `screenshots.spec.ts` (2, one per width 1280 and 390): writes screenshots to `e2e/screenshots/`; it makes no assertions.

## Manual checks that remain

- Print and Save as PDF in each target browser: layout of the report and invoice, no navigation or buttons, page breaks. Automated tests only check that `window.print` is called.
- Real phone-width and touch layout (tap targets, filters sheet, combo box on a touch keyboard), including a real device.
- Visual fidelity to the approved mockups and the glacier palette, in both light and dark (e2e only saves screenshots; it does not compare them).
- Installing the PWA from the browser and its icon on a real desktop and phone; the e2e tests check the manifest, the service worker and offline shell only.
- Light theme contrast: the light theme's muted grey text is about 3.7:1 on the page background, below the 4.5:1 AA target for small text, and is not covered by any test.
- Timer behaviour over long periods: a laptop sleeping, a browser tab in the background (the ring is local between 15-second re-syncs), clock changes.
- DST and unusual time zones against a real browser time zone.
- Opening a downloaded backup in a SQLite tool and restoring from it (e2e only checks that the download has the right file name).
- Screen reader and keyboard-only use of the combo boxes and dialogs.
- Upgrade path: a database from an earlier build opens with migrations (only migration 1 exists today).
