import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { ZodError, type ZodTypeAny, type z } from 'zod';
import type { Config } from '@timebill/shared';
import type { Db } from './db.js';
import { loadConfig } from './config.js';
import { AppError } from './errors.js';
import { BadPeriodError } from './lib/period.js';
import * as S from './schemas.js';
import { getLookups, updateTask } from './services/catalog.js';
import { createManualEntry, deleteEntry, listEntries, updateEntry } from './services/entries.js';
import { createInvoice, getInvoice, listInvoices, previewInvoice } from './services/invoices.js';
import { buildReport } from './services/reports.js';
import { discardTimer, getTimer, pauseTimer, resumeTimer, startTimer, stopTimer } from './services/timer.js';

export interface AppOptions {
  db: Db;
  now?: () => Date;
  config?: Config;
  /** Directory with built web files; served with SPA fallback when it exists. */
  staticDir?: string | null;
}

function parse<T extends ZodTypeAny>(schema: T, data: unknown): z.output<T> {
  const r = schema.safeParse(data ?? {});
  if (!r.success) throw zodToError(r.error);
  return r.data;
}
function zodToError(e: ZodError): AppError {
  const i = e.issues[0];
  const where = i && i.path.length ? `${i.path.join('.')}: ` : '';
  return new AppError('VALIDATION', `${where}${i?.message ?? 'Invalid request'}`, e.issues);
}

export function buildApp(opts: AppOptions): FastifyInstance {
  const { db } = opts;
  const now = opts.now ?? (() => new Date());
  const config = opts.config ?? loadConfig();
  const app = Fastify({ logger: false });

  // Accept an empty body with a JSON content type (POST /timer/pause etc.).
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    const text = String(body);
    if (text.trim() === '') return done(null, {});
    try {
      done(null, JSON.parse(text));
    } catch {
      done(new AppError('VALIDATION', 'Malformed JSON body'), undefined);
    }
  });

  app.setErrorHandler((err: unknown, _req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.status).send({ error: { code: err.code, message: err.message, details: err.details } });
    }
    if (err instanceof BadPeriodError) {
      return reply.status(400).send({ error: { code: 'VALIDATION', message: err.message } });
    }
    const e = err as { statusCode?: number; message?: string };
    if (e.statusCode && e.statusCode >= 400 && e.statusCode < 500) {
      return reply.status(e.statusCode).send({ error: { code: 'VALIDATION', message: e.message ?? 'Bad request' } });
    }
    app.log.error(err);
    return reply.status(500).send({ error: { code: 'INTERNAL', message: 'Internal server error' } });
  });

  const dist = opts.staticDir && fs.existsSync(path.join(opts.staticDir, 'index.html')) ? opts.staticDir : null;
  if (dist) app.register(fastifyStatic, { root: dist });

  app.setNotFoundHandler((req, reply) => {
    const url = req.url.split('?')[0]!;
    if (dist && req.method === 'GET' && !url.startsWith('/api/') && url !== '/api') {
      return (reply as unknown as { sendFile(f: string): unknown }).sendFile('index.html');
    }
    return reply.status(404).send({ error: { code: 'NOT_FOUND', message: `Route ${req.method} ${url} not found` } });
  });

  const id = (req: { params: unknown }) => parse(S.idParam, req.params).id;

  app.get('/api/config', async () => config);
  app.get('/api/lookups', async () => getLookups(db));
  app.patch('/api/tasks/:id', async (req) => updateTask(db, id(req), parse(S.updateTaskSchema, req.body)));

  app.get('/api/entries', async (req) => {
    const q = parse(S.entriesQuerySchema, req.query);
    return { entries: listEntries(db, { fromUtc: q.from, toUtc: q.to, clientId: q.clientId }) };
  });
  app.post('/api/entries', async (req, reply) => {
    const e = createManualEntry(db, parse(S.createEntrySchema, req.body), now());
    return reply.status(201).send(e);
  });
  app.patch('/api/entries/:id', async (req) => updateEntry(db, id(req), parse(S.updateEntrySchema, req.body)));
  app.delete('/api/entries/:id', async (req, reply) => {
    deleteEntry(db, id(req));
    return reply.status(204).send();
  });

  app.get('/api/timer', async () => ({ timer: getTimer(db, now()) }));
  app.post('/api/timer/start', async (req) => ({ timer: startTimer(db, parse(S.startTimerSchema, req.body), now()) }));
  app.post('/api/timer/pause', async () => ({ timer: pauseTimer(db, now()) }));
  app.post('/api/timer/resume', async () => ({ timer: resumeTimer(db, now()) }));
  app.post('/api/timer/stop', async () => stopTimer(db, now()));
  app.post('/api/timer/discard', async (_req, reply) => {
    discardTimer(db);
    return reply.status(204).send();
  });

  app.get('/api/reports', async (req) => buildReport(db, parse(S.reportQuerySchema, req.query), config.currency));

  app.post('/api/invoices/preview', async (req) => previewInvoice(db, parse(S.invoiceSchema, req.body), config.currency));
  app.post('/api/invoices', async (req, reply) => {
    const inv = createInvoice(db, parse(S.invoiceSchema, req.body), now(), config.currency);
    return reply.status(201).send(inv);
  });
  app.get('/api/invoices', async () => listInvoices(db, config.currency));
  app.get('/api/invoices/:id', async (req) => getInvoice(db, id(req), config.currency));

  app.get('/api/export/db', async (_req, reply) => {
    const tmp = path.join(os.tmpdir(), `timebill-export-${process.pid}-${Date.now()}.db`);
    db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    try {
      const buf = fs.readFileSync(tmp);
      const day = now().toISOString().slice(0, 10);
      return reply
        .header('Content-Type', 'application/vnd.sqlite3')
        .header('Content-Disposition', `attachment; filename="timebill-backup-${day}.db"`)
        .send(buf);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  });

  return app;
}

// Vercel's Fastify detection loads this file (src/app.*) and needs a default export that is a
// function or server. Build the real app lazily on the first request so startup cannot crash.
let vercelApp: Promise<FastifyInstance> | undefined;
export default async function handler(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) {
  vercelApp ??= (async () => {
    const { openDb } = await import('./db.js');
    const app = buildApp({ db: openDb(), staticDir: null });
    await app.ready();
    return app;
  })();
  const app = await vercelApp;
  app.server.emit('request', req, res);
}
