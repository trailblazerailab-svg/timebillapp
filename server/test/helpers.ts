import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/build-app';
import { openDb, type Db } from '../src/db';

export interface Ctx {
  app: FastifyInstance;
  db: Db;
  clock: { t: Date };
  at(iso: string): void;
  req(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, body?: unknown): Promise<{ status: number; body: any; raw: Buffer }>;
}

export function makeCtx(start = '2026-12-11T09:00:00.000Z', db: Db = openDb(':memory:')): Ctx {
  const clock = { t: new Date(start) };
  const app = buildApp({ db, now: () => clock.t });
  return {
    app,
    db,
    clock,
    at: (iso) => {
      clock.t = new Date(iso);
    },
    async req(method, url, body) {
      const res = await app.inject({
        method,
        url,
        ...(body !== undefined ? { payload: body as object } : {}),
      });
      let parsed: any = null;
      try {
        parsed = res.body ? JSON.parse(res.body) : null;
      } catch {
        parsed = null;
      }
      return { status: res.statusCode, body: parsed, raw: res.rawPayload };
    },
  };
}

export const fields = (over: Record<string, unknown> = {}) => ({
  client: 'Acme',
  project: 'Site',
  task: 'Design',
  billable: true,
  hourlyRate: 100,
  ...over,
});

export async function addEntry(c: Ctx, startAt: string, endAt: string, over: Record<string, unknown> = {}) {
  const r = await c.req('POST', '/api/entries', { ...fields(over), startAt, endAt });
  if (r.status !== 201) throw new Error(`addEntry failed: ${JSON.stringify(r.body)}`);
  return r.body;
}
