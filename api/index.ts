// Vercel serverless function for the TimeBill API. vercel.json routes /api/* here; the
// web app is served as static files from web/dist. Locally, `npm run dev` runs the
// server entry (server/src/index.ts) instead.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildApp } from '../server/src/build-app.js';
import { openDb } from '../server/src/db.js';

// Created once per warm instance. The SQLite file lives in /tmp (see db.ts), so data
// does not survive a cold start.
const app = buildApp({ db: openDb(), staticDir: null });

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await app.ready();
  app.server.emit('request', req, res);
}
