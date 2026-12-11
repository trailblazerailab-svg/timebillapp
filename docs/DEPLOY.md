# Deploying to Vercel

`vercel.json` defines one Vercel project with two services:

| Service | Root | Public path | Notes |
|---|---|---|---|
| `server` | `server/` | `/api/*` | Fastify app. Entry: `server/src/vercel.ts` (exports the app, no `listen`). |
| `web` | `web/` | everything else | Vite build. Hash routing, so the catch-all rewrite needs no SPA rules. |

There are no bindings: the browser calls `/api` on the same domain, and the two services never call each other.

Local check of the whole setup: `vercel dev` (needs the Vercel CLI and `vercel login`; not yet run for this repo).

## Data does not persist yet

Vercel functions cannot write to the project folder; only `/tmp` is writable, and it is per instance and cleared on cold starts. On Vercel the SQLite file therefore lives at `/tmp/timebill.db` (override with `TIMEBILL_DB`), and entries, invoices and the running timer will disappear without warning. Treat a Vercel deployment as a demo until the store moves to a hosted database (for example Turso/libSQL or Postgres). That change also ends the "single user, local, no login" default (spec item 24) and is the same step the mobile plan needs (PLAN.md section 7). The database access is isolated in `server/src/db.ts` and `server/src/services/`.

## Other notes

- `server/package.json` pins Node 24 (`engines`) because `node:sqlite` needs Node 22.13 or newer and Vercel offers 22 and 24.
- The service worker only registers on production builds and never caches `/api`.
- Environment variables: `TIMEBILL_CURRENCY`, `TIMEBILL_CURRENCY_SYMBOL`, `TIMEBILL_DB`.
