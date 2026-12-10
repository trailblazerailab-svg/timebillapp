# TimeBill

TimeBill is a single-user freelance time and billing tracker. You record time with a timer (optionally a Pomodoro work and break plan) or by manual entry, tag it with client, project and task, see weekly or monthly reports, and turn unbilled time into printable invoices. It runs locally in the browser against one SQLite file. There is no login.

Requirements are in `TimeBill_featuresV4.txt` (41 items). `PLAN.md` holds the phased plan, `docs/API.md` the HTTP API, and `CLAUDE.md` the settled design decisions.

## Features and where they map in the spec

| Area | What it does | Spec items |
|---|---|---|
| Timer | Start, pause, resume, stop, discard. Optional intended duration (Focus style). Start and stop times come from the server clock. A running timer survives a reload or restart. | 1, 6, 9 |
| Pomodoro | Intended duration split into user-defined work and break blocks. Breaks are saved on the entry and excluded from its duration. | 7, 8, 20 |
| Entry fields | Client, project, task, billable flag, hourly rate (shown only when billable). | 2, 5 |
| Combo boxes | Pick an existing value or type a new one. Project list is narrowed to the client, task list to the project. A new value shows a "will be saved" hint. Picking an existing task fills its rate. | 3, 4, 10, 33, 34, 35 |
| Manual entry | Date, start and end instead of the timer. No break field. | 10, 21 |
| Entries | List of the last 60 days, edit and delete for unbilled entries. | (hardening, PLAN phase 6) |
| Storage | SQLite file, same schema for timer and manual entries. | 12, 25 |
| Reports | Weekly or monthly, hours and revenue by client, project and optional task. Pivot-style client and project checkboxes, All/Billed/Unbilled filter, four summary cards. | 13 to 16, 36 to 38, 40 |
| Invoicing | Per-client "Generate invoice" on the report, with a preview. Covers that client's unbilled billable entries in the period and filters on screen. Rate is snapshotted. | 17, 19, 22, 39, 41 |
| Print | Print button on the report and on each invoice; use the browser's Save as PDF. | 23, 31 |
| Time and currency | UTC storage, local display, weeks start Monday, one currency from configuration. | 29, 30 |
| Rate on the task | Rate is stored on the task; billed amounts use the invoice snapshot. | 18, 19 |
| Billable lock | A task's billable flag cannot change once any entry is billed. | 32 |
| Backup | `GET /api/export/db` downloads a consistent copy of the database. | (hardening) |

## Quick start

Requirements: Node.js 26 (the server uses the built-in `node:sqlite` module) and npm.

```
npm install
npm run seed -w server     # optional: sample data for the week of 7 to 13 Dec 2026
npm run dev                # API on http://localhost:3001, web on http://localhost:5173
```

Open http://localhost:5173. Vite proxies `/api` to port 3001. The seed command refuses to run if the database already has data; use `npm run seed -w server -- --reset` to wipe and reseed. The sample data is dated December 2026, so use the report's previous and next buttons to reach that week.

Run the built app (one process, one port):

```
npm run build              # type-checks and builds web/dist
npm start                  # server on http://127.0.0.1:3001 also serves web/dist
```

`npm start` runs the TypeScript server through `tsx`; there is no separate server build. If `web/dist` does not exist the server still starts but serves only the API.

## Environment variables

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3001` | Server port. If you change it in development, update the proxy target in `web/vite.config.ts`. |
| `HOST` | `127.0.0.1` | Interface the server binds to. Not reachable from other machines by default. |
| `TIMEBILL_DB` | `data/timebill.db` | SQLite file path, relative to the server's working directory. Use `:memory:` for a throwaway database. |
| `TIMEBILL_CURRENCY` | `USD` | Currency code returned in `/api/config`, reports and invoices. |
| `TIMEBILL_CURRENCY_SYMBOL` | `$` | Symbol the web app shows before amounts. |

Currency is a label only; there is no conversion.

## Project layout

```
shared/   TypeScript API contract (shared/src/types.ts), used by server and web
server/   Fastify API, node:sqlite data layer, services, seed script, Vitest tests
  src/db.ts       schema migrations and query helpers
  src/services/   catalog, entries, timer, reports, invoices
  src/lib/        duration, money, period (time zones), pomodoro, timer math
web/      React 18 + Vite app, hash routing, theme.css tokens, Vitest tests
e2e/      end-to-end tests
docs/     API.md, ARCHITECTURE.md, USER_GUIDE.md, TESTING.md
```

## Tests

| Command | Runs |
|---|---|
| `npm test` | Vitest in shared (no tests yet), server and web |
| `npm run test -w server` | Server unit and API tests only |
| `npm run test -w web` | Web component and unit tests only |
| `npm run test:e2e` | The e2e workspace |
| `npm run typecheck` | TypeScript checks for shared, server and web |

See `docs/TESTING.md` for what each suite covers and the manual checks that remain.

## Data and backup

With the npm scripts the server runs in `server/`, so the database is `server/data/timebill.db` (plus `-wal` and `-shm` files while running; WAL mode). The `data/` folder is git-ignored.

To back up, open `http://localhost:3001/api/export/db` (or `http://localhost:5173/api/export/db` in dev). It returns `timebill-backup-YYYY-MM-DD.db`, a consistent copy made with `VACUUM INTO`. The web UI has no backup button yet. To restore, stop the server and replace the database file with the backup.

## Web first, mobile later

The app is built web-first with mobile-friendly screens: layouts start at phone width, tap targets are at least 44px, colours and spacing are tokens in `web/src/theme.css`, and business rules live on the server and in `shared/`. The planned mobile path is:

1. An installable PWA (manifest and service worker). Not built yet.
2. A wrapper such as Capacitor, or a React Native rewrite of the screens, reusing the API.

A phone cannot reach a SQLite file on a laptop, so the backend must become reachable (hosted, or with a sync layer). That breaks spec item 24 (single user, local, no login): accounts or at least authentication, HTTPS and a non-loopback `HOST` will be needed. All data access already goes through the API so the store can change without touching the screens.

## Known limitations

- No authentication and no CORS or TLS setup; keep the default loopback binding.
- Only billable entries with a rate can be invoiced. Non-billable entries stay unbilled forever; they show in hours but never in billed or unbilled amounts.
- Billed entries cannot be edited or deleted, and there is no way to void or reissue an invoice.
- Entries are not checked for overlap with each other.
- The Entries screen shows the last 60 days only, with no search or filter.
- Reports and invoices need the server's time zone support (`Intl`); the browser's time zone is sent with each request. An entry belongs to the period of its start time, so an entry crossing midnight or a period boundary counts wholly in the period where it started.
- The timer shows "Time is up" when the intended time is reached but keeps running until you stop it. There is no sound or browser notification.
- The timer display ticks locally and re-syncs with the server about every 15 seconds.
- Backup has no UI button, and restore is manual.
- The e2e suite is under development; check `e2e/` for its current state.
- No PWA, no offline mode, no CSV export.
