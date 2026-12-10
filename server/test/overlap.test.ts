import { beforeEach, describe, expect, it } from 'vitest';
import { addEntry, fields, makeCtx, type Ctx } from './helpers';

let c: Ctx;
beforeEach(() => {
  c = makeCtx();
});
const post = (s: string, e: string) => c.req('POST', '/api/entries', { ...fields(), startAt: s, endAt: e });

describe('entry overlap', () => {
  it('rejects overlapping create with CONFLICT naming the entry', async () => {
    await addEntry(c, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z');
    const r = await post('2026-12-07T09:30:00Z', '2026-12-07T10:30:00Z');
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('CONFLICT');
    expect(r.body.error.message).toContain('Acme / Site / Design');
    expect(r.body.error.message).toContain('09:00-10:00 UTC');
    expect((await c.req('GET', '/api/entries')).body.entries).toHaveLength(1);
  });

  it('allows adjacent entries', async () => {
    await addEntry(c, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z');
    expect((await post('2026-12-07T10:00:00Z', '2026-12-07T11:00:00Z')).status).toBe(201);
    expect((await post('2026-12-07T08:00:00Z', '2026-12-07T09:00:00Z')).status).toBe(201);
  });

  it('rejects overlapping update but allows updating against itself', async () => {
    const a = await addEntry(c, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z');
    const b = await addEntry(c, '2026-12-07T10:00:00Z', '2026-12-07T11:00:00Z');
    expect((await c.req('PATCH', `/api/entries/${b.id}`, { startAt: '2026-12-07T09:45:00Z' })).status).toBe(409);
    expect((await c.req('PATCH', `/api/entries/${a.id}`, { endAt: '2026-12-07T09:50:00Z' })).status).toBe(200);
    expect((await c.req('PATCH', `/api/entries/${a.id}`, { task: 'Other', hourlyRate: 100 })).status).toBe(200);
  });

  it('billed entries still block', async () => {
    await addEntry(c, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z');
    const inv = await c.req('POST', '/api/invoices', { clientId: 1, period: 'week', date: '2026-12-07', tz: 'UTC' });
    expect(inv.status).toBe(201);
    expect((await post('2026-12-07T09:30:00Z', '2026-12-07T09:45:00Z')).status).toBe(409);
  });

  it('timer stop still saves an overlapping entry', async () => {
    await addEntry(c, '2026-12-11T09:10:00Z', '2026-12-11T09:20:00Z');
    expect((await c.req('POST', '/api/timer/start', { ...fields() })).status).toBeLessThan(300);
    c.at('2026-12-11T09:40:00.000Z');
    const stop = await c.req('POST', '/api/timer/stop');
    expect(stop.status).toBe(200);
    expect(stop.body.entry.source).toBe('timer');
    expect((await c.req('GET', '/api/entries')).body.entries).toHaveLength(2);
  });
});
