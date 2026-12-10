# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Current state

The app is built and tested: a web-first TimeBill (timer with Pomodoro, manual entry, entries list, report dashboard, invoicing, print to PDF). `TimeBill_featuresV4.txt` is the source of truth for requirements (41 items); `TimeBill_featuresV3.txt`, `V2`, `V1` and `_Draft` are earlier versions. `PLAN.md` holds the plan and design decisions. Docs: `README.md`, `docs/API.md` (the HTTP contract), `docs/ARCHITECTURE.md`, `docs/USER_GUIDE.md`, `docs/TESTING.md`.

## Commands

Node.js is not on the Bash PATH by default here: `export PATH="$PATH:/c/Program Files/nodejs"`.

- `npm install` (root, npm workspaces: `shared`, `server`, `web`, `e2e`)
- `npm run dev`: server on :3001 and Vite on :5173 (proxies `/api`)
- `npm run build` then `npm start`: server serves `web/dist` and `/api`
- `npm run seed -w server`: sample data (`-- --reset` wipes first). DB file is `server/data/timebill.db` (override with `TIMEBILL_DB`; `PORT` sets the port)
- `npm test`: server (59) and web (79) Vitest suites. One suite: `npm test -w server` or `npm test -w web`. One file or test: `npx vitest run <file> -t "<name>"` from inside that workspace
- `npm run test:e2e`: Playwright (49 tests) against system Edge (`channel: 'msedge'`, no browser download), builds web first
- Type-check: `npx tsc -p server --noEmit` and `npx tsc -p web --noEmit`

## Architecture

- `shared/src/types.ts` is the frozen API contract used by both sides. Change it additively and update `docs/API.md`, `server/` and `web/` together.
- `server/`: Fastify with zod validation, built-in `node:sqlite` (not better-sqlite3: Node 26 has no prebuilt binary, and `db.ts` loads it through `createRequire` because Vite cannot import it). `lib/` holds pure logic (duration, Pomodoro in active time, periods by IANA timezone, money), `services/` the catalog, entries, timer, reports and invoices, `app.ts` the routes. `buildApp({db, now, config, staticDir})` is injectable for tests.
- `web/`: React 18 + Vite, hash routing, typed `api.ts`, screens in `screens/`, reusable `ComboBox`, all colours and spacing in `theme.css` (glacier palette). The UI mirrors the server's Pomodoro phase maths locally between syncs; an e2e test keeps the two in agreement.
- `e2e/test-server.ts` wraps the real app and adds a test-only `POST /__e2e/reset?seed=1`.

Rules worth knowing before changing behaviour:
- Duration is never stored: end minus start minus break and pause segments. Manual entries have no breaks.
- The hourly rate lives on the task. Invoicing copies it onto the invoice line (`rate_snapshot`), and billed entries and reports use that snapshot. "Billed" and "invoiced" are one status.
- Invoicing is one transaction over the client's unbilled billable entries in the report period and filters (spec 39 and 41). A repeat call returns 409 `NOTHING_TO_INVOICE`.
- Names are unique per parent, case-insensitive, and created on write. Project and task lists are narrowed by the chosen client and project.
- Only Stop saves a timer entry; Pause records a pause segment.
- Web first, mobile later (PLAN.md section 7): keep logic in the server or shared modules and all data access behind the API.

## Known gaps

None open from the first build. Remaining limits: no CSV export, database restore is manual, light-theme muted text (`#68808f`) is slightly under AA contrast, no manual theme toggle, and mobile needs a reachable server later (PLAN.md section 7).

Other behaviour to keep in mind: manual entries that overlap any other entry get 409 `CONFLICT` (timer stop is never blocked), the service worker only registers in production builds and never caches `/api`, and the UI follows `prefers-color-scheme` (print stays light).
