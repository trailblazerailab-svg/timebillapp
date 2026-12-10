# Testing

## Strategy

| Layer | Tool | What it protects |
|---|---|---|
| Unit | Vitest | Pure logic: duration, money rounding, Pomodoro schedule, timer and pause math, time zone periods, web helpers |
| API | Vitest with Fastify `inject` and an in-memory SQLite database, fixed clock | Routes, validation, error format, billing rules, report totals, invoice atomicity |
| Component | Vitest, jsdom, Testing Library, mocked `fetch` | Screens and the ComboBox behave as the spec describes |
| End to end | Playwright (spec item 28) in `e2e/` | A few full flows in a real browser against a real server |

The priorities from PLAN.md: duration with Pomodoro breaks; rate snapshot and invoice atomicity including double submit; report totals against known data; timer recovery and pause timestamps.

## How to run

From the repo root (Node 26):

| Command | Runs |
|---|---|
| `npm test` | Vitest in `shared`, `server` and `web` (shared has no tests yet) |
| `npm run test -w server` | Server suites only |
| `npm run test -w web` | Web suites only |
| `npm run test:e2e` | The `e2e` workspace's `test` script. At the time of writing `e2e/package.json` holds a placeholder script that only echoes a message; the Playwright suite is being added, so read `e2e/` for current instructions. |
| `npm run typecheck` | `tsc` for shared, server and web |
| `npm run build` | Type-checks the web app and builds it |

Server tests use `:memory:` databases and an injected clock, so they need no running server, files or network.

## Server suites (54 tests)

`server/test/logic.test.ts` (19): duration with and without breaks, overlapping segments, zero for bad ranges; money rounding; Pomodoro block schedule, last-block clipping, phase lookup, break materialisation; active time with closed and open pauses; finished and remaining; break spans split around pauses; periods (Monday weeks, months, leap February, year-end labels, local midnight in a zone, DST, bad input).

`server/test/api.test.ts` (21): config; error format for unknown routes and bad ids; database export; names created on write and case-insensitive matching; same task name under different parents; rate stored on the task and filled for existing tasks; rate required for billable; non-billable earns nothing; `PATCH /tasks`; manual entry create, list, update, delete; time validation; filters by range and client; timer lifecycle (none initially, simple timer, second timer rejected, Pomodoro with pause and resume producing break and pause segments, stop mid-break, stop while paused, discard, restart persistence, empty JSON body on action routes).

`server/test/billing.test.ts` (14): report totals against hand calculation (client, project, task), `includeTasks` and project filter, monthly view, grouping by local date in a zone, query validation; invoice preview changes nothing; second identical call returns `NOTHING_TO_INVOICE`; concurrent double submit yields one invoice; a mid-transaction failure leaves nothing billed; project, client and period scoping; a rate change after invoicing leaves invoices and billed amounts unchanged; status filter; billed entries cannot be edited or deleted and the billable flag is locked; the seed script's data set loads and totals match.

## Web suites (57 tests)

- `src/lib/lib.test.ts` (21): money, hours and clock formatting; period navigation; Pomodoro segment preview; local countdown (running, paused, finished, phase rollover, open-ended); entry form math and validation; filter checkbox state; lookup narrowing; report query string.
- `src/App.test.tsx` (2): hash route parsing; header, nav and switching to manual entry.
- `src/components/ComboBox.test.tsx` (7): combobox semantics, picking, filtering while typing, new-value hint and add row, no hint for existing values, empty message, keyboard use.
- `src/screens/TimerScreen.test.tsx` (8): restore a running timer and tick, idle form with Pomodoro preview, validation, start request, pause and resume, finished state, stop and save, periodic re-sync.
- `src/screens/ManualScreen.test.tsx` (7): live duration and amount, rate field hidden when non-billable, validation without server calls, existing task fills rate, narrowed lists, save and lookup refresh, server error message.
- `src/screens/EntriesScreen.test.tsx` (3): billed entries read-only with a badge, delete after confirmation, edit via PATCH.
- `src/screens/ReportScreen.test.tsx` (9): cards, rows and per-client billing state; request parameters and refetch on changes; partly ticked client checkbox, Select all and Clear; task detail and non-billable marking; filters sheet and print; invoice preview, confirm and link; invoice failure message; error banner and empty states.

## End-to-end

The e2e suite is expected to cover the main user flows in a browser: create a manual entry, run a timer with Pomodoro, reload during a timer, report filtering, generating an invoice and trying a second one, print view, and backup download. Confirm the actual list in `e2e/` once it lands.

## Manual checks that remain

- Print and Save as PDF in each target browser: layout of the report and invoice, no navigation or buttons, page breaks. Automated tests only check that `window.print` is called.
- Real phone-width and touch layout (tap targets, filters sheet, combo box on a touch keyboard), including a real device.
- Visual fidelity to the approved mockups and the glacier palette.
- Timer behaviour over long periods: a laptop sleeping, a browser tab in the background (the ring is local between 15-second re-syncs), clock changes.
- DST and unusual time zones against a real browser time zone.
- Downloading `/api/export/db` and opening the file in a SQLite tool; restoring from it.
- Screen reader and keyboard-only use of the combo boxes and dialogs.
- Upgrade path: a database from an earlier build opens with migrations (only migration 1 exists today).
