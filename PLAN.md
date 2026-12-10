# TimeBill Development Plan

Plan and design record. The app described here is built; see CLAUDE.md for current state and commands. Requirements come from `TimeBill_featuresV4.txt` (features 1-41). Deviation from this plan: the database layer uses Node's built-in `node:sqlite` instead of `better-sqlite3`.

## 1. Assumptions to confirm before starting

| Decision | Proposed default | Why |
|---|---|---|
| Users | Single user, runs locally, no login | The spec mentions no accounts or sharing |
| Store (feature 12) | SQLite database file | Invoicing must be atomic and the reports need grouping and filtering. CSV or Excel can't give transactions. A CSV export can be added later |
| Backend | Node.js + TypeScript, Fastify, `better-sqlite3` | One language across the stack. Python is not installed on this machine |
| Frontend | React + Vite + TypeScript | A web front (feature 11) with several interactive screens |
| Tests | Vitest (unit and API), Playwright (a few end-to-end flows) | |

Check that Node.js is installed before starting. If you prefer a different stack, only Phase 0 changes.

## 2. Data model

- `client(id, name)`
- `project(id, client_id, name)`
- `task(id, project_id, name, billable, hourly_rate)`. The rate lives here (feature 18).
- `time_entry(id, task_id, start_at, end_at, source[timer|manual], pomodoro_work_min, pomodoro_break_min, status[unbilled|billed], invoice_id)`
- `break_segment(id, time_entry_id, start_at, end_at)`. Recorded only for Pomodoro timer entries.
- `invoice(id, client_id, created_at, total)`
- `invoice_line(id, invoice_id, time_entry_id, minutes, rate_snapshot, amount)`. This is the rate snapshot from feature 19.
- `active_timer`, a single row holding the running timer so it survives a page reload.

Rules:
- Duration is never stored. It is `end_at - start_at - sum(break_segment)` (feature 20). Manual entries have no breaks (feature 21).
- `billed` and `invoiced` are one status flag (feature 22).
- Client, project and task names are unique within their parent, matched case-insensitively. This keeps the dropdown values from duplicating.

## 3. API surface

- `GET /lookups`: clients, projects and tasks for the dropdowns. Create-on-write: a new name sent with an entry creates the record.
- `POST /timer/start`, `POST /timer/pause`, `POST /timer/resume`, `POST /timer/stop`, `GET /timer`
- `POST /entries` (manual), `GET /entries`, `PATCH /entries/:id`, `DELETE /entries/:id`
- `GET /reports?period=week|month&date=&clients=&projects=&groupBy=&includeTasks=`
- `POST /invoices` with `{clientId}`. It runs in a single DB transaction: select unbilled entries, snapshot the rates, write the lines, set status to billed.
- `GET /invoices`, `GET /invoices/:id`

## 4. Phases

### Phase 0: Project setup
Repo structure (`server/`, `web/`), TypeScript config, lint and format, test runners, a dev script that starts both servers, and git initialised. Then update `CLAUDE.md` with the real commands.
Done when: one command starts the app and one command runs the (empty) test suites.

### Phase 1: Data layer
SQLite schema and migrations, the repository functions, and the duration function.
Done when: unit tests cover duration with and without breaks, name uniqueness, and the rate stored on the task.

### Phase 2: Entry form and manual entry (features 2-5, 10)
- The reusable combo box: pick from previous values or type a new one. Project options are limited to the chosen client and task options to the chosen project. Picking an existing task fills in its stored rate; a new name shows a "new, will be saved" hint.
- Billable toggle, with the rate field shown only when billable.
- Manual Entry button swaps the timer view for the manual form. Start and end are required, with no break field.
Done when: a manual entry saves, and its new client, project and task names appear in the dropdowns afterwards.

### Phase 3: Timer (features 1, 6-9)
- Start, pause, resume and stop, with timestamps recorded by the server and not the browser clock.
- Intended-duration setting, as in the Windows Focus app.
- Pomodoro option: user-defined work and break lengths, with the intended duration split automatically into segments. Break periods are written as `break_segment` rows.
- Active timer state is restored after a page reload.
Done when: a Pomodoro session produces an entry whose derived duration excludes its breaks.

### Phase 4: Reports (features 13-16, 23)
- Dashboard screen opened from a Generate Report option.
- Week and month views.
- Hours and revenue grouped by client, then project, with optional task detail.
- Pivot-style checkboxes and filters for client and project.
- Billed amount and outstanding unbilled amount, read from the status flag.
- Approved mockup extras: an All/Billed/Unbilled status filter, a task-detail toggle, and a Generate invoice button on each client row of the report (it invoices that client's unbilled entries for the period shown).
- Print button on the dashboard that prints the current report view to PDF (feature 23), using a print stylesheet that hides filters and controls.
Done when: report totals match hand-calculated figures from a seeded test data set.

### Phase 5: Invoicing (feature 17, decisions 19 and 22)
- Generate Invoice button per client, with a preview of the unbilled entries and total first.
- Atomic transaction with the rate snapshot. Nothing is billed twice, even if the button is clicked twice.
- Invoice list and detail view. Printable or exportable invoice if wanted.
Done when: changing a task's rate after invoicing leaves old invoices and billed report amounts unchanged.

### Phase 6: Polish and hardening
Input validation (end after start, overlapping entries, negative rates), edit and delete of entries, empty states, backup or export of the database file, and the Playwright end-to-end flows.

## 5. Testing priorities

1. Duration calculation, including Pomodoro breaks.
2. Rate snapshot and invoice atomicity, including a double-click or two requests at once.
3. Report totals against known data.
4. Timer recovery after reload, and pause and resume timestamps.

## 6. Defaults (confirmed in V2, features 24-32)

- Timezone: store UTC, display local time, and group weeks and months by local time. Weeks start on Monday.
- Currency: a single currency symbol set in a config value.
- Invoice output: an on-screen invoice with a print stylesheet, printable to PDF the same way as the dashboard.
- Billable flag: a task's billable flag cannot be changed once any of its entries is billed.

## 7. Web first, mobile later

Decision: build for web browsers first. The app is repurposed as a mobile app later. The approved mockups (timer, manual entry, dashboard) were drawn as phone screens in the glacier palette, so they are the design reference for both.

Rules that keep the later mobile step cheap:
- **Responsive, mobile-first layout:** design each screen at phone width first, then widen it for desktop. On desktop the dashboard can show the report and the filters side by side, as in the mockup. On a phone the filters open as a separate screen or sheet.
- **Glacier palette as design tokens:** put colours, radii and spacing in one theme file (CSS variables) so they carry over.
- **Touch-friendly controls:** tap targets of at least 44px, with no hover-only behaviour.
- **Logic stays out of the UI:** duration, revenue and invoicing rules live in the backend and shared TypeScript modules, so a mobile client reuses them unchanged.
- **Installable web app (PWA) as the first mobile step:** add a manifest and service worker once the web app is stable. A wrapper such as Capacitor, or a React Native rewrite of the screens, can follow.

Open question for the mobile step: the web app runs against a local SQLite file on one machine. A phone needs a reachable server, either a hosted backend with accounts or a sync layer. This is deliberately deferred, but it will break the "single user, local, no login" default (spec item 24). Keep all data access behind the API so the store can change without touching the screens.
