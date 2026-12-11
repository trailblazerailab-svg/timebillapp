import { buildApp } from './app.js';
import { openDb } from './db.js';

/**
 * Vercel entry point: exports the Fastify instance instead of calling listen().
 * Vercel serves the web app from its own service, so no static files here.
 *
 * Vercel's filesystem is read-only except /tmp, so the SQLite file lives there
 * unless TIMEBILL_DB says otherwise. /tmp is per-instance and is wiped on cold
 * starts, so data does NOT persist on Vercel until the store moves to a hosted
 * database (see docs/DEPLOY.md).
 */
const file = process.env.TIMEBILL_DB || (process.env.VERCEL ? '/tmp/timebill.db' : undefined);
const db = file ? openDb(file) : openDb();
const app = buildApp({ db, staticDir: null });

export default app;
