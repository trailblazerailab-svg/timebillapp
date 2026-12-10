# TimeBill architecture

## Components and data flow

```
Browser (React, hash routes)
   |  fetch /api/...  (JSON)
   v
Vite dev server :5173 --proxy /api--> Fastify server :3001  (npm start: serves web/dist too)
                                         |
                                         v
                                  services/ (rules) --> db.ts --> node:sqlite --> data/timebill.db
shared/src/types.ts  <-- imported by both web and server (the API contract)
```

- `shared/`: TypeScript types only (`Config`, `Entry`, `ActiveTimer`, `ReportResponse`, `Invoice`, ...). Timestamps are ISO-8601 UTC strings, money is a number rounded to 2 decimals, durations are minutes.
- `server/`: `app.ts` wires routes and validation (zod schemas in `schemas.ts`); `services/` hold the business rules (`catalog`, `entries`, `timer`, `reports`, `invoices`); `lib/` holds pure functions (`duration`, `money`, `period`, `pomodoro`, `timer`); `db.ts` owns the schema and a small transaction helper. `buildApp({ db, now, config, staticDir })` takes the clock and database as parameters, which is what the API tests use.
- `web/`: presentation and form state only. Duration, revenue and invoice rules come from the server; the web only previews (live duration and amount on forms, local countdown).
- All timestamps that matter (timer start, pause, stop) are taken from the server clock, never the browser's.

## Data model

Defined in `server/src/db.ts` (migration 1, tracked with `PRAGMA user_version`). Foreign keys are on; the file runs in WAL mode.

| Table | Columns |
|---|---|
| `client` | `id`, `name`, `name_key` (unique, lower-cased trimmed name) |
| `project` | `id`, `client_id` (cascade), `name`, `name_key`; unique (`client_id`, `name_key`) |
| `task` | `id`, `project_id` (cascade), `name`, `name_key`, `billable` (0/1), `hourly_rate` (REAL, null or >= 0); unique (`project_id`, `name_key`) |
| `time_entry` | `id`, `task_id`, `start_at`, `end_at`, `source` (`timer` or `manual`), `pomodoro_work_min`, `pomodoro_break_min`, `status` (`unbilled` or `billed`), `invoice_id`, `created_at` |
| `break_segment` | `id`, `time_entry_id` (cascade), `kind` (`break` or `pause`), `start_at`, `end_at` |
| `invoice` | `id`, `number` (unique, `INV-0001`), `client_id`, `created_at`, `period_start`, `period_end`, `total` |
| `invoice_line` | `id`, `invoice_id` (cascade), `time_entry_id` (unique), `minutes`, `rate_snapshot`, `amount` |
| `active_timer` | `id` (forced to 1), `task_id`, `started_at`, `intended_min`, `pomodoro_total_min`, `pomodoro_work_min`, `pomodoro_break_min` |
| `timer_pause` | `id`, `start_at`, `end_at` (null while paused) |

Names are unique per parent and compared case-insensitively through `name_key`; the first-entered casing is kept for display. A write with an unknown name creates the client, project or task (`resolveTask` in `services/catalog.ts`, inside a transaction).

There is no stored duration column. The `time_entry.pomodoro_*` columns record the plan used; the actual breaks are in `break_segment`. `billed` and `invoiced` are the single `status` column (spec item 22).

## How duration is derived

`lib/duration.ts`: duration = `end_at - start_at - union(break and pause segments clipped to the entry)`. Overlapping segments are merged so nothing is subtracted twice, and a non-positive range gives 0. Manual entries have no segments. Entry minutes are rounded to 4 decimals (one second is kept); revenue is `ms / 3600000 * rate` rounded to 2 decimals. Every read (`loadEntryRows`) recomputes this, so editing times or segments can never leave a stale value.

## Timer, Pomodoro and pause model

State is in the database (`active_timer` and `timer_pause`), so it survives reloads and server restarts. One timer at a time (`TIMER_ACTIVE` otherwise).

- Active time = wall time since start minus pause intervals (`lib/timer.ts`). An open pause runs to "now".
- Pomodoro phases are scheduled in active time (`lib/pomodoro.ts`): work, break, work, break, until the total is used up; the last block is clipped, and there is no trailing break if the total ends on a work block. Pausing therefore freezes the phase clock.
- When the intended time is reached the timer only reports `finished: true`; it keeps running until stopped.
- On stop, pauses are saved as `pause` segments and every break block that has started becomes a `break` segment (an in-progress break is clipped to the stop time). Break spans are converted from active time to wall-clock time and split around pauses so a break never overlaps a pause. Stopping while paused ends the entry where the pause began and drops the open pause.
- `GET /api/timer` returns computed fields (`activeSeconds`, `phase`, `phaseRemainingSeconds`, `remainingSeconds`, `finished`) for a given `serverNow`. The web app keeps that snapshot, ticks locally every second and re-syncs about every 15 seconds.

## Time zones and periods

Storage is UTC. Report and invoice requests carry an IANA `tz` and an anchor `date` (YYYY-MM-DD, local). `lib/period.ts` computes the period (Monday to Sunday, or calendar month) and converts local midnights to UTC instants, including DST days, using `Intl.DateTimeFormat`. An entry belongs to the period if its UTC `start_at` is in `[fromUtc, toUtc)`; it is not split across a boundary. An unknown zone or bad date gives `VALIDATION`.

## Rate on task and invoice snapshot

- The rate lives on `task.hourly_rate`. The rate field on forms creates or updates that task's rate. A billable task cannot be created or used without a rate.
- Unbilled amounts use the task's current rate.
- Creating an invoice copies the rate and amount to `invoice_line.rate_snapshot` and `amount`. For billed entries `loadEntryRows` reads the snapshot (`hourlyRate` and `amount`), so later task rate changes never alter past invoices or billed report amounts.
- A task's `billable` flag is locked once any of its entries is billed (`ALREADY_BILLED`). Billed entries cannot be edited or deleted.

## Invoicing transaction and double-submit protection

`createInvoice` (`services/invoices.ts`) runs inside `tx()`, which uses `BEGIN IMMEDIATE`, taking the write lock before reading. In that one transaction it selects the client's unbilled billable entries that have a rate, in the requested period and `clientId:projectId` filter; fails with `NOTHING_TO_INVOICE` if none; inserts the invoice, sets its number from the row id, inserts one `invoice_line` per entry, and updates each entry with `WHERE status = 'unbilled'`, raising `CONFLICT` if a row did not change (which rolls everything back). Because the lock is taken first, a second concurrent or repeated identical request sees no unbilled entries and gets `409 NOTHING_TO_INVOICE`; `invoice_line.time_entry_id` is also unique as a last guard. `POST /api/invoices/preview` runs the same selection read-only. The web dialog also disables its buttons while a request is in flight.

## Overlap rule for manual entries

`assertNoOverlap` in `services/entries.ts` runs inside the transaction of `createManualEntry` and `updateEntry`. It compares the new `[startAt, endAt)` with every other entry's start and end (timer or manual, billed or not; the entry being updated is excluded). Breaks and pauses are ignored, so the whole span counts. An overlap throws `CONFLICT` (409) with a message naming the clashing entry. Entries that only touch (one ends when the next starts) are allowed. `stopTimer` does not call it, so a timer stop is always saved, and the running timer is not checked. The web shows the message next to the time fields on the Manual screen and in the Entries edit dialog (`EntryForm`), not as the generic banner.

## Error format

All errors are `{ "error": { "code", "message", "details"? } }`. Codes and status: `VALIDATION` 400, `NOT_FOUND` 404, `NO_TIMER` 404, `CONFLICT` 409, `ALREADY_BILLED` 409, `NOTHING_TO_INVOICE` 409, `TIMER_ACTIVE` 409, `INTERNAL` 500. Zod failures become `VALIDATION` with the first issue as message; unknown routes give `NOT_FOUND` JSON (unless the server is serving the web app, where non-API GETs fall back to `index.html`). The web `api.ts` turns these into `ApiClientError(code, message, status)` and shows the message in a banner; a network failure becomes code `NETWORK`.

## Web app structure

- `main.tsx`, `App.tsx`: header, nav, and a hash router. Routes: `#/timer` (default), `#/manual`, `#/entries`, `#/report`, `#/invoices`, `#/invoices/:id`. Invoices are reached from the Report screen and are highlighted under Report.
- `AppContext.tsx`: loads lookups (clients, projects, tasks with rates) and the currency symbol once, and exposes `refreshLookups()` which screens call after saving.
- `api.ts`: the only place that calls `fetch`; one typed function per endpoint using `@timebill/shared` types. `exportDbUrl` is a plain URL for the backup download.
- `screens/`: `TimerScreen`, `ManualScreen`, `EntriesScreen`, `ReportScreen`, `InvoicesScreen` (list and detail).
- `components/`: `ComboBox`, `EntryFields` and `EntryForm` (shared by timer, manual and edit), `FiltersPanel`, `Dialog`, `Banner`, `ProgressRing`, `SegmentBar`, `Stepper`, `Toggle`, `Segmented`, `Icons`.
- `lib/`: pure helpers (format, period navigation, entry ranges, filters, lookup narrowing, countdown, local Pomodoro segment preview, form validation, PWA registration). `period.ts` `shiftAnchor` moves a week by 7 days and a month by one month keeping the day-of-month (clamped to the month length; returning to the current month gives today), so Weekly after paging months shows the week containing that day. `entryRange.ts` maps the Entries range (30 days, 60 days default, 6 months, All time) to the `from` query; the screen fetches that range and shows 100 rows at a time with Load more.
- Footer (`App.tsx`): a Download backup link to `/api/export/db` (`exportDbUrl`), hidden when printing.
- `theme.css`: the glacier palette and spacing as CSS variables (`--bg`, `--card`, `--ink`, `--muted`, `--accent`, `--deep`, `--frost`, `--danger`, `--ok`, `--radius-*`, `--space-*`, `--tap: 44px`, `--font`). `styles.css` uses only these tokens. A `@media screen and (prefers-color-scheme: dark)` block overrides the same variables for a dark glacier palette; there is no manual toggle, and because it is screen-only, printing stays light. A `min-width: 900px` media query switches the report to side-by-side filters; below that the filters open as a sheet. An `@media print` block hides navigation, filters and buttons (`.no-print`) and shows `.print-only` headings.
- ComboBox: an input with `role="combobox"` and a listbox. Typing filters the options (case-insensitive substring); the chevron shows the full list; arrows, Enter and Escape work. While typing, the popup is shown only if something matches. Text not matching an existing option exactly shows the inline "New ... It will be saved to your list." hint, and an `Add "x" as new ...` row appears in the list when the list is showing. The popup closes on Tab, Enter, Escape, picking a row, or focus leaving the field, so it never covers the fields below. The parent screen passes narrowed options (`lib/lookups.ts`) and an empty-list message; picking an existing task fills the rate and billable flag.

## PWA and offline shell

`web/public/manifest.webmanifest` (standalone display, glacier colours), PNG icons (192, 512, maskable 512, apple-touch) generated by `web/scripts/make-icons.mjs`, and `web/public/sw.js`. `lib/pwa.ts` registers `/sw.js` at scope `/` only in production builds (`import.meta.env.PROD`), so the Vite dev server never has a service worker. The worker pre-caches the shell (`/`, manifest, two icons). Page navigations go network first, falling back to the cached shell and then to a built-in "TimeBill is offline" page. Built assets and icons are cache first. It does not handle `/api/` requests at all, so API data and the backup download always go to the network and are never cached. Offline, the shell opens and API calls fail with the normal error banner.

## Decisions

1. **node:sqlite instead of better-sqlite3.** Spec item 26 names better-sqlite3, but Node 26 has no prebuilt binaries for it and there is no compiler toolchain assumed. `node:sqlite` is built in (loaded with `createRequire` because Vite and Vitest do not recognise it as a builtin). The data-access code is small and isolated in `db.ts`.
2. **SQLite over CSV or Excel.** Invoicing needs atomic state changes, and reports need grouping and filtering. A CSV export can be added later (item 25).
3. **Duration is never stored.** Derived from start, end and segments so edits cannot drift (item 20).
4. **Rate on the task, snapshot on the invoice line.** (items 18 and 19.)
5. **Pause and break are one table** (`break_segment.kind`), so duration subtracts a single set of spans.
6. **Server clock for timers**, and timer state in the database, so a reload or a second browser tab shows the same timer.
7. **Hash routing.** The server and Vite need no route configuration, static hosting, the PWA scope and a later wrapper work without rewrite rules.
8. **Create on write.** Entries send names, not ids; the server finds or creates records, so forms need no separate "add client" step.
9. **Hosting.** In production one Fastify process serves the API and `web/dist`; it binds to 127.0.0.1 by default.
10. **Billed means locked.** Billed entries are read-only and the billable flag is locked, instead of supporting credit notes. A later invoice-void feature would be the way to change this.
11. **Errors as data.** One JSON error shape with stable codes that the UI shows as messages.
12. **Print via CSS.** Print and Save as PDF use the browser's print dialog and a print stylesheet; there is no server-side PDF generation (item 31).
