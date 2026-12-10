import { beforeEach, describe, expect, it } from 'vitest';
import { addEntry, fields, makeCtx, type Ctx } from './helpers';

let c: Ctx;
beforeEach(() => {
  c = makeCtx();
});

describe('basics', () => {
  it('serves config', async () => {
    const r = await c.req('GET', '/api/config');
    expect(r.body).toEqual({ currency: 'USD', currencySymbol: '$', weekStart: 'monday' });
  });
  it('returns the error format for unknown routes and bad ids', async () => {
    const r = await c.req('GET', '/api/nope');
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe('NOT_FOUND');
    expect((await c.req('GET', '/api/invoices/abc')).status).toBe(400);
    expect((await c.req('GET', '/api/invoices/99')).status).toBe(404);
  });
  it('exports the database', async () => {
    await addEntry(c, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z');
    const r = await c.req('GET', '/api/export/db');
    expect(r.status).toBe(200);
    expect(r.raw.subarray(0, 15).toString('latin1')).toBe('SQLite format 3');
  });
});

describe('names, rates and lookups', () => {
  it('creates names on write and keeps first casing, case-insensitively', async () => {
    await addEntry(c, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z');
    const e2 = await addEntry(c, '2026-12-07T11:00:00Z', '2026-12-07T12:00:00Z', {
      client: 'ACME',
      project: 'site',
      task: 'DESIGN',
      hourlyRate: undefined,
    });
    expect(e2.client).toBe('Acme');
    expect(e2.project).toBe('Site');
    expect(e2.task).toBe('Design');
    const { clients } = (await c.req('GET', '/api/lookups')).body;
    expect(clients).toHaveLength(1);
    expect(clients[0].projects).toHaveLength(1);
    expect(clients[0].projects[0].tasks).toHaveLength(1);
  });
  it('same task name under different projects/clients is separate', async () => {
    await addEntry(c, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z');
    await addEntry(c, '2026-12-07T10:00:00Z', '2026-12-07T11:00:00Z', { project: 'Other' });
    await addEntry(c, '2026-12-07T11:00:00Z', '2026-12-07T12:00:00Z', { client: 'Beta' });
    const { clients } = (await c.req('GET', '/api/lookups')).body;
    expect(clients.map((x: any) => x.name)).toEqual(['Acme', 'Beta']);
    expect(clients[0].projects.map((p: any) => p.name)).toEqual(['Other', 'Site']);
  });
  it('stores the rate on the task and fills it for existing tasks', async () => {
    await addEntry(c, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z', { hourlyRate: 85 });
    const lk = (await c.req('GET', '/api/lookups')).body.clients[0].projects[0].tasks[0];
    expect(lk).toMatchObject({ name: 'Design', billable: true, hourlyRate: 85 });
    const e = await addEntry(c, '2026-12-08T09:00:00Z', '2026-12-08T10:00:00Z', { hourlyRate: undefined });
    expect(e.hourlyRate).toBe(85);
    expect(e.amount).toBe(85);
    // entering a new rate updates the task (and thus unbilled entries)
    await addEntry(c, '2026-12-09T09:00:00Z', '2026-12-09T10:00:00Z', { hourlyRate: 90 });
    const list = (await c.req('GET', '/api/entries')).body.entries;
    expect(list.map((x: any) => x.hourlyRate)).toEqual([90, 90, 90]);
  });
  it('requires a rate for billable entries without a stored rate', async () => {
    const r = await c.req('POST', '/api/entries', {
      ...fields({ hourlyRate: undefined }),
      startAt: '2026-12-07T09:00:00Z',
      endAt: '2026-12-07T10:00:00Z',
    });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION');
    // nothing was created (atomic)
    expect((await c.req('GET', '/api/lookups')).body.clients).toEqual([]);
  });
  it('non-billable entries need no rate and earn nothing', async () => {
    const e = await addEntry(c, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z', { task: 'Call', billable: false, hourlyRate: undefined });
    expect(e.billable).toBe(false);
    expect(e.amount).toBe(0);
    expect(e.minutes).toBe(60);
  });
  it('PATCH /tasks updates rate and validates', async () => {
    await addEntry(c, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z');
    const id = (await c.req('GET', '/api/lookups')).body.clients[0].projects[0].tasks[0].id;
    expect((await c.req('PATCH', `/api/tasks/${id}`, { hourlyRate: 120 })).body.hourlyRate).toBe(120);
    expect((await c.req('PATCH', `/api/tasks/${id}`, { hourlyRate: -1 })).status).toBe(400);
    expect((await c.req('PATCH', `/api/tasks/${id}`, { hourlyRate: null })).status).toBe(400); // billable needs a rate
    expect((await c.req('PATCH', `/api/tasks/${id}`, { billable: false, hourlyRate: null })).body).toMatchObject({ billable: false, hourlyRate: null });
    expect((await c.req('PATCH', '/api/tasks/999', { hourlyRate: 1 })).status).toBe(404);
  });
});

describe('manual entries', () => {
  it('creates, lists, updates and deletes', async () => {
    const e = await addEntry(c, '2026-12-07T09:00:00Z', '2026-12-07T10:30:00Z');
    expect(e).toMatchObject({ source: 'manual', minutes: 90, amount: 150, status: 'unbilled', invoiceId: null, breaks: [] });
    expect(e.startAt).toBe('2026-12-07T09:00:00.000Z');

    const upd = await c.req('PATCH', `/api/entries/${e.id}`, { endAt: '2026-12-07T11:00:00Z', task: 'Build', hourlyRate: 100 });
    expect(upd.status).toBe(200);
    expect(upd.body).toMatchObject({ minutes: 120, task: 'Build', hourlyRate: 100 }); // billable inherited by the new task
  });
  it('updating onto a new billable task without a rate fails', async () => {
    const e = await addEntry(c, '2026-12-07T09:00:00Z', '2026-12-07T10:30:00Z', { billable: false, hourlyRate: undefined });
    const ok = await c.req('PATCH', `/api/entries/${e.id}`, { task: 'Build' });
    expect(ok.status).toBe(200);
    expect(ok.body.billable).toBe(false);
    const bad = await c.req('PATCH', `/api/entries/${e.id}`, { billable: true });
    expect(bad.status).toBe(400);
    const good = await c.req('PATCH', `/api/entries/${e.id}`, { billable: true, hourlyRate: 70 });
    expect(good.body).toMatchObject({ billable: true, hourlyRate: 70, amount: 105 });
  });
  it('validates times', async () => {
    const same = await c.req('POST', '/api/entries', { ...fields(), startAt: '2026-12-07T09:00:00Z', endAt: '2026-12-07T09:00:00Z' });
    expect(same.status).toBe(400);
    const rev = await c.req('POST', '/api/entries', { ...fields(), startAt: '2026-12-07T10:00:00Z', endAt: '2026-12-07T09:00:00Z' });
    expect(rev.status).toBe(400);
    const bad = await c.req('POST', '/api/entries', { ...fields(), startAt: 'yesterday', endAt: '2026-12-07T09:00:00Z' });
    expect(bad.status).toBe(400);
    const e = await addEntry(c, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z');
    expect((await c.req('PATCH', `/api/entries/${e.id}`, { endAt: '2026-12-07T08:00:00Z' })).status).toBe(400);
    expect((await c.req('PATCH', '/api/entries/999', { endAt: '2026-12-07T08:00:00Z' })).status).toBe(404);
    expect((await c.req('POST', '/api/entries', { client: 'x' })).status).toBe(400);
  });
  it('filters by date range and client', async () => {
    await addEntry(c, '2026-12-07T09:00:00Z', '2026-12-07T10:00:00Z');
    await addEntry(c, '2026-12-09T09:00:00Z', '2026-12-09T10:00:00Z', { client: 'Beta' });
    const all = (await c.req('GET', '/api/entries')).body.entries;
    expect(all.map((e: any) => e.client)).toEqual(['Beta', 'Acme']); // newest first
    const r = (await c.req('GET', '/api/entries?from=2026-12-08T00:00:00Z&to=2026-12-10T00:00:00Z')).body.entries;
    expect(r).toHaveLength(1);
    const cid = all.find((e: any) => e.client === 'Acme').clientId;
    expect((await c.req('GET', `/api/entries?clientId=${cid}`)).body.entries).toHaveLength(1);
    const del = await c.req('DELETE', `/api/entries/${all[0].id}`);
    expect(del.status).toBe(204);
    expect((await c.req('GET', '/api/entries')).body.entries).toHaveLength(1);
    expect((await c.req('DELETE', `/api/entries/${all[0].id}`)).status).toBe(404);
  });
});

describe('timer', () => {
  const start = (extra: Record<string, unknown> = {}) => c.req('POST', '/api/timer/start', { ...fields(), ...extra });

  it('has no timer initially and errors without one', async () => {
    expect((await c.req('GET', '/api/timer')).body).toEqual({ timer: null });
    for (const p of ['pause', 'resume', 'stop', 'discard']) {
      const r = await c.req('POST', `/api/timer/${p}`);
      expect(r.status).toBe(404);
      expect(r.body.error.code).toBe('NO_TIMER');
    }
  });

  it('runs a simple timer with an intended duration and saves on stop', async () => {
    const s = await start({ intendedMin: 30 });
    expect(s.status).toBe(200);
    expect(s.body.timer).toMatchObject({
      status: 'running', intendedMin: 30, pomodoro: null, phase: null, phaseIndex: 0, phaseRemainingSeconds: null,
      activeSeconds: 0, remainingSeconds: 1800, finished: false, startedAt: '2026-12-11T09:00:00.000Z',
    });
    c.at('2026-12-11T09:10:00Z');
    const g = (await c.req('GET', '/api/timer')).body.timer;
    expect(g).toMatchObject({ activeSeconds: 600, remainingSeconds: 1200, serverNow: '2026-12-11T09:10:00.000Z' });
    c.at('2026-12-11T09:40:00Z');
    expect((await c.req('GET', '/api/timer')).body.timer.finished).toBe(true);
    const stop = await c.req('POST', '/api/timer/stop');
    expect(stop.status).toBe(200);
    expect(stop.body.entry).toMatchObject({ source: 'timer', minutes: 40, amount: 66.67, breaks: [], endAt: '2026-12-11T09:40:00.000Z' });
    expect((await c.req('GET', '/api/timer')).body.timer).toBeNull();
    expect((await c.req('GET', '/api/entries')).body.entries).toHaveLength(1);
  });

  it('rejects a second timer and invalid starts', async () => {
    await start();
    const r = await start();
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('TIMER_ACTIVE');
    await c.req('POST', '/api/timer/discard');
    expect((await start({ hourlyRate: undefined, task: 'Brand new' })).status).toBe(400);
    expect((await start({ intendedMin: -5 })).status).toBe(400);
    expect((await start({ pomodoro: { totalMin: 60, workMin: 0, breakMin: 5 } })).status).toBe(400);
  });

  it('pomodoro with pause and resume: phases in active time and break/pause segments on stop', async () => {
    await start({ pomodoro: { totalMin: 60, workMin: 25, breakMin: 5 } });
    c.at('2026-12-11T09:10:00Z');
    const p = await c.req('POST', '/api/timer/pause');
    expect(p.body.timer.status).toBe('paused');
    expect(p.body.timer.pauses).toEqual([{ startAt: '2026-12-11T09:10:00.000Z', endAt: null }]);
    expect((await c.req('POST', '/api/timer/pause')).status).toBe(409);
    c.at('2026-12-11T09:18:00Z'); // still paused: active time frozen at 10 min
    expect((await c.req('GET', '/api/timer')).body.timer).toMatchObject({ activeSeconds: 600, phase: 'work', phaseRemainingSeconds: 900 });
    c.at('2026-12-11T09:20:00Z');
    const r = await c.req('POST', '/api/timer/resume');
    expect(r.body.timer.status).toBe('running');
    expect(r.body.timer.pauses).toEqual([{ startAt: '2026-12-11T09:10:00.000Z', endAt: '2026-12-11T09:20:00.000Z' }]);
    expect((await c.req('POST', '/api/timer/resume')).status).toBe(409);
    // active 25 min at 09:35 -> break begins
    c.at('2026-12-11T09:35:00Z');
    expect((await c.req('GET', '/api/timer')).body.timer).toMatchObject({
      activeSeconds: 1500, phase: 'break', phaseIndex: 1, phaseRemainingSeconds: 300, remainingSeconds: 2100,
    });
    c.at('2026-12-11T09:40:00Z');
    expect((await c.req('GET', '/api/timer')).body.timer).toMatchObject({ phase: 'work', phaseIndex: 2, phaseRemainingSeconds: 1500 });
    const stop = await c.req('POST', '/api/timer/stop');
    const e = stop.body.entry;
    expect(e.breaks).toEqual([
      { kind: 'pause', startAt: '2026-12-11T09:10:00.000Z', endAt: '2026-12-11T09:20:00.000Z' },
      { kind: 'break', startAt: '2026-12-11T09:35:00.000Z', endAt: '2026-12-11T09:40:00.000Z' },
    ]);
    expect(e.minutes).toBe(25); // 40 wall - 10 pause - 5 break
    expect(e.amount).toBe(41.67);
  });

  it('stopping mid-break clips the partial break; stopping while paused ends at the pause', async () => {
    await start({ pomodoro: { totalMin: 60, workMin: 25, breakMin: 5 } });
    c.at('2026-12-11T09:27:00Z');
    let e = (await c.req('POST', '/api/timer/stop')).body.entry;
    expect(e.breaks).toEqual([{ kind: 'break', startAt: '2026-12-11T09:25:00.000Z', endAt: '2026-12-11T09:27:00.000Z' }]);
    expect(e.minutes).toBe(25);

    c.at('2026-12-11T10:00:00Z');
    await start({ task: 'Other', hourlyRate: 50 });
    c.at('2026-12-11T10:20:00Z');
    await c.req('POST', '/api/timer/pause');
    c.at('2026-12-11T10:50:00Z');
    e = (await c.req('POST', '/api/timer/stop')).body.entry;
    expect(e.endAt).toBe('2026-12-11T10:20:00.000Z');
    expect(e.breaks).toEqual([]);
    expect(e.minutes).toBe(20);
  });

  it('discard removes the timer without an entry', async () => {
    await start();
    expect((await c.req('POST', '/api/timer/discard')).status).toBe(204);
    expect((await c.req('GET', '/api/timer')).body.timer).toBeNull();
    expect((await c.req('GET', '/api/entries')).body.entries).toHaveLength(0);
  });

  it('survives a restart because it lives in the database file', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const path = await import('node:path');
    const { openDb } = await import('../src/db');
    const dir = mkdtempSync(path.join(tmpdir(), 'timebill-'));
    const file = path.join(dir, 'restart.db');
    try {
      const db1 = openDb(file);
      const c1 = makeCtx('2026-12-11T09:00:00.000Z', db1);
      await c1.req('POST', '/api/timer/start', { ...fields(), pomodoro: { totalMin: 60, workMin: 25, breakMin: 5 } });
      c1.at('2026-12-11T09:05:00Z');
      await c1.req('POST', '/api/timer/pause');
      await c1.app.close();
      db1.close();

      const db2 = openDb(file);
      const c2 = makeCtx('2026-12-11T09:30:00.000Z', db2);
      const t = (await c2.req('GET', '/api/timer')).body.timer;
      expect(t).toMatchObject({ status: 'paused', client: 'Acme', activeSeconds: 300, startedAt: '2026-12-11T09:00:00.000Z' });
      c2.at('2026-12-11T09:31:00Z');
      const resumed = await c2.req('POST', '/api/timer/resume');
      expect(resumed.body.timer.status).toBe('running');
      c2.at('2026-12-11T09:41:00Z');
      const e = (await c2.req('POST', '/api/timer/stop')).body.entry;
      expect(e.minutes).toBe(15); // 5 before pause + 10 after resume
      await c2.app.close();
      db2.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('an empty JSON body is accepted on action routes', async () => {
    await start();
    const r = await c.app.inject({ method: 'POST', url: '/api/timer/pause', headers: { 'content-type': 'application/json' }, payload: '' });
    expect(r.statusCode).toBe(200);
  });
});
