import { beforeEach, describe, expect, it } from 'vitest';
import { seed } from '../src/seed';
import { addEntry, makeCtx, type Ctx } from './helpers';

let c: Ctx;
beforeEach(() => {
  c = makeCtx();
});

const week = (over: Record<string, unknown> = {}) => ({ period: 'week', date: '2026-12-09', tz: 'UTC', ...over });
const q = (o: Record<string, string>) => '?' + new URLSearchParams(o).toString();

/** Hand-calculated data set (all UTC, week of Mon 7 - Sun 13 Dec 2026). */
async function seedWeek() {
  // Acme / Site: Design $100 (120m + 90m), Build $50 (60m), Kickoff non-billable (30m); Acme / Docs: Write $80 (75m)
  await addEntry(c, '2026-12-07T09:00:00Z', '2026-12-07T11:00:00Z');
  await addEntry(c, '2026-12-08T09:00:00Z', '2026-12-08T10:30:00Z');
  await addEntry(c, '2026-12-09T09:00:00Z', '2026-12-09T10:00:00Z', { task: 'Build', hourlyRate: 50 });
  await addEntry(c, '2026-12-09T10:00:00Z', '2026-12-09T10:30:00Z', { task: 'Kickoff', billable: false, hourlyRate: undefined });
  await addEntry(c, '2026-12-10T09:00:00Z', '2026-12-10T10:15:00Z', { project: 'Docs', task: 'Write', hourlyRate: 80 });
  // Beta / Web: Dev $120 (60m)
  await addEntry(c, '2026-12-11T08:00:00Z', '2026-12-11T09:00:00Z', { client: 'Beta', project: 'Web', task: 'Dev', hourlyRate: 120 });
  // outside the week
  await addEntry(c, '2026-11-30T09:00:00Z', '2026-11-30T10:00:00Z');
  await addEntry(c, '2026-12-14T09:00:00Z', '2026-12-14T10:00:00Z');
}
const ids = async () => {
  const { clients } = (await c.req('GET', '/api/lookups')).body;
  return { acme: clients.find((x: any) => x.name === 'Acme'), beta: clients.find((x: any) => x.name === 'Beta') };
};

describe('reports', () => {
  it('weekly totals match hand calculation, grouped client > project > task', async () => {
    await seedWeek();
    const r = (await c.req('GET', '/api/reports' + q({ period: 'week', date: '2026-12-09', tz: 'UTC', includeTasks: 'true' }))).body;
    expect(r).toMatchObject({ start: '2026-12-07', end: '2026-12-13', label: 'Mon 7 Dec to Sun 13 Dec 2026', currency: 'USD' });
    // minutes 120+90+60+30+75+60 = 435 ; revenue 200+150+50+100+120 = 620
    expect(r.totals).toEqual({ minutes: 435, revenue: 620, billed: 0, unbilled: 620 });
    expect(r.clients.map((x: any) => x.name)).toEqual(['Acme', 'Beta']);
    const acme = r.clients[0];
    expect(acme).toMatchObject({ minutes: 375, revenue: 500, billed: 0, unbilled: 500 });
    expect(acme.projects.map((p: any) => [p.name, p.minutes, p.revenue])).toEqual([
      ['Docs', 75, 100],
      ['Site', 300, 400],
    ]);
    const site = acme.projects[1];
    expect(site.tasks.map((t: any) => [t.name, t.minutes, t.revenue, t.billable])).toEqual([
      ['Build', 60, 50, true],
      ['Design', 210, 350, true],
      ['Kickoff', 30, 0, false],
    ]);
    expect(r.clients[1]).toMatchObject({ minutes: 60, revenue: 120 });
  });
  it('omits tasks unless includeTasks and supports project filter', async () => {
    await seedWeek();
    const { acme, beta } = await ids();
    const r = (await c.req('GET', '/api/reports' + q({ period: 'week', date: '2026-12-09', tz: 'UTC' }))).body;
    expect(r.clients[0].projects[0].tasks).toBeUndefined();
    const docs = acme.projects.find((p: any) => p.name === 'Docs');
    const f = (await c.req('GET', '/api/reports' + q({ period: 'week', date: '2026-12-09', tz: 'UTC', projects: `${acme.id}:${docs.id},${beta.id}:${beta.projects[0].id}` }))).body;
    expect(f.totals).toEqual({ minutes: 135, revenue: 220, billed: 0, unbilled: 220 });
    expect(f.clients.map((x: any) => x.projects.length)).toEqual([1, 1]);
    // repeated query params
    const rep = (await c.req('GET', `/api/reports?period=week&date=2026-12-09&tz=UTC&projects=${acme.id}:${docs.id}&projects=${beta.id}:${beta.projects[0].id}`)).body;
    expect(rep.totals.revenue).toBe(220);
  });
  it('monthly view', async () => {
    await seedWeek();
    const m = (await c.req('GET', '/api/reports' + q({ period: 'month', date: '2026-12-20', tz: 'UTC' }))).body;
    expect(m).toMatchObject({ start: '2026-12-01', end: '2026-12-31', label: 'December 2026' });
    expect(m.totals).toEqual({ minutes: 495, revenue: 720, billed: 0, unbilled: 720 }); // + Dec 14 (60m, $100)
    const nov = (await c.req('GET', '/api/reports' + q({ period: 'month', date: '2026-11-05', tz: 'UTC' }))).body;
    expect(nov.totals).toMatchObject({ minutes: 60, revenue: 100 });
  });
  it('groups by local date of the entry start in the given timezone', async () => {
    // New York is UTC-5 in December
    await addEntry(c, '2026-12-07T04:30:00Z', '2026-12-07T05:30:00Z'); // Sun 6 Dec 23:30 local: previous week
    await addEntry(c, '2026-12-07T05:00:00Z', '2026-12-07T06:00:00Z'); // Mon 7 Dec 00:00 local: this week
    await addEntry(c, '2026-12-14T04:59:00Z', '2026-12-14T06:00:00Z'); // Sun 13 Dec 23:59 local: this week
    await addEntry(c, '2026-12-14T05:00:00Z', '2026-12-14T06:00:00Z'); // Mon 14 Dec 00:00 local: next week
    const ny = (await c.req('GET', '/api/reports' + q({ period: 'week', date: '2026-12-09', tz: 'America/New_York' }))).body;
    expect(ny.totals.minutes).toBe(60 + 61);
    const utc = (await c.req('GET', '/api/reports' + q({ period: 'week', date: '2026-12-09', tz: 'UTC' }))).body;
    expect(utc.totals.minutes).toBe(60 + 60); // Dec 7 04:30, 05:00 in; Dec 14 out
    // month boundary: Dec 1 04:30Z is still Nov 30 in New York
    await addEntry(c, '2026-12-01T04:30:00Z', '2026-12-01T05:30:00Z', { task: 'Late' });
    const decNy = (await c.req('GET', '/api/reports' + q({ period: 'month', date: '2026-12-15', tz: 'America/New_York' }))).body;
    const novNy = (await c.req('GET', '/api/reports' + q({ period: 'month', date: '2026-11-15', tz: 'America/New_York' }))).body;
    expect(novNy.totals.minutes).toBe(60);
    expect(decNy.totals.minutes).toBe(60 + 60 + 61 + 60); // the Dec 1 04:30Z entry belongs to November locally
  });
  it('validates the query', async () => {
    expect((await c.req('GET', '/api/reports?period=year&date=2026-12-09&tz=UTC')).status).toBe(400);
    expect((await c.req('GET', '/api/reports?period=week&date=2026-12-09&tz=Mars/Base')).status).toBe(400);
    expect((await c.req('GET', '/api/reports?period=week&date=2026-02-31&tz=UTC')).status).toBe(400);
    expect((await c.req('GET', '/api/reports?period=week&date=2026-12-09&tz=UTC&projects=abc')).status).toBe(400);
    const empty = (await c.req('GET', '/api/reports?period=week&date=2026-12-09&tz=UTC')).body;
    expect(empty.totals).toEqual({ minutes: 0, revenue: 0, billed: 0, unbilled: 0 });
    expect(empty.clients).toEqual([]);
  });
});

describe('invoices', () => {
  const body = async (client: 'acme' | 'beta' = 'acme', over: Record<string, unknown> = {}) => ({
    clientId: (await ids())[client].id,
    ...week(),
    ...over,
  });

  it('previews without changing anything, then creates in one step', async () => {
    await seedWeek();
    const prev = await c.req('POST', '/api/invoices/preview', await body());
    expect(prev.status).toBe(200);
    expect(prev.body).toMatchObject({ client: 'Acme', periodStart: '2026-12-07', periodEnd: '2026-12-13', currency: 'USD', total: 500 });
    expect(prev.body.lines.map((l: any) => [l.project, l.task, l.minutes, l.rate, l.amount])).toEqual([
      ['Site', 'Design', 120, 100, 200],
      ['Site', 'Design', 90, 100, 150],
      ['Site', 'Build', 60, 50, 50],
      ['Docs', 'Write', 75, 80, 100],
    ]);
    expect((await c.req('GET', '/api/invoices')).body.invoices).toEqual([]);

    c.at('2026-12-12T10:00:00Z');
    const inv = await c.req('POST', '/api/invoices', await body());
    expect(inv.status).toBe(201);
    expect(inv.body).toMatchObject({ id: 1, number: 'INV-0001', total: 500, createdAt: '2026-12-12T10:00:00.000Z', client: 'Acme' });
    expect(inv.body.lines).toHaveLength(4);
    expect((await c.req('GET', '/api/invoices/1')).body).toEqual(inv.body);
    const list = (await c.req('GET', '/api/invoices')).body.invoices;
    expect(list).toHaveLength(1);
    expect(list[0].lines).toBeUndefined();

    // entries flagged billed; the non-billable and out-of-period ones stay unbilled
    const entries = (await c.req('GET', '/api/entries')).body.entries;
    const billed = entries.filter((e: any) => e.status === 'billed');
    expect(billed).toHaveLength(4);
    expect(billed.every((e: any) => e.invoiceId === 1)).toBe(true);
    expect(entries.find((e: any) => e.task === 'Kickoff').status).toBe('unbilled');
    expect(entries.filter((e: any) => e.startAt.startsWith('2026-12-14') || e.startAt.startsWith('2026-11-30')).every((e: any) => e.status === 'unbilled')).toBe(true);
  });

  it('second identical call is 409 NOTHING_TO_INVOICE and creates no invoice', async () => {
    await seedWeek();
    expect((await c.req('POST', '/api/invoices', await body())).status).toBe(201);
    const again = await c.req('POST', '/api/invoices', await body());
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('NOTHING_TO_INVOICE');
    expect((await c.req('GET', '/api/invoices')).body.invoices).toHaveLength(1);
    const prev = await c.req('POST', '/api/invoices/preview', await body());
    expect(prev.body).toMatchObject({ lines: [], total: 0 });
  });

  it('concurrent double submit creates exactly one invoice', async () => {
    await seedWeek();
    const b = await body();
    const [r1, r2] = await Promise.all([c.req('POST', '/api/invoices', b), c.req('POST', '/api/invoices', b)]);
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
    expect((await c.req('GET', '/api/invoices')).body.invoices).toHaveLength(1);
  });

  it('is atomic: a failure part-way leaves nothing billed and no invoice', async () => {
    await seedWeek();
    const ents = (await c.req('GET', '/api/entries')).body.entries.filter((e: any) => e.client === 'Acme' && e.billable);
    const victim = ents.find((e: any) => e.task === 'Write').id;
    c.db.exec(
      `CREATE TRIGGER boom BEFORE UPDATE ON time_entry WHEN NEW.id = ${victim} AND NEW.status = 'billed'
       BEGIN SELECT RAISE(ABORT, 'boom'); END`,
    );
    const r = await c.req('POST', '/api/invoices', await body());
    expect(r.status).toBe(500);
    expect(r.body.error.code).toBe('INTERNAL');
    const count = (t: string) => (c.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
    expect([count('invoice'), count('invoice_line')]).toEqual([0, 0]);
    expect((await c.req('GET', '/api/entries')).body.entries.every((e: any) => e.status === 'unbilled')).toBe(true);
    c.db.exec('DROP TRIGGER boom');
    const ok = await c.req('POST', '/api/invoices', await body());
    expect(ok.status).toBe(201);
    expect(ok.body.number).toBe('INV-0001');
  });

  it('respects project filters, client scope and period', async () => {
    await seedWeek();
    const { acme } = await ids();
    const docs = acme.projects.find((p: any) => p.name === 'Docs');
    const inv = await c.req('POST', '/api/invoices', await body('acme', { projects: [`${acme.id}:${docs.id}`] }));
    expect(inv.body).toMatchObject({ total: 100, number: 'INV-0001' });
    expect(inv.body.lines).toHaveLength(1);
    // the rest of Acme's week is still unbilled and invoiceable
    const rest = await c.req('POST', '/api/invoices', await body());
    expect(rest.body).toMatchObject({ total: 400, number: 'INV-0002' });
    // Beta is untouched until asked
    const beta = await c.req('POST', '/api/invoices', await body('beta'));
    expect(beta.body).toMatchObject({ total: 120, number: 'INV-0003' });
    // a different period picks up the out-of-week entry only
    const next = await c.req('POST', '/api/invoices', await body('acme', { date: '2026-12-14' }));
    expect(next.body.total).toBe(100);
    expect((await c.req('POST', '/api/invoices', { ...(await body()), clientId: 999 })).status).toBe(404);
  });

  it('rate change after invoicing leaves invoices and billed amounts unchanged', async () => {
    await seedWeek();
    await c.req('POST', '/api/invoices', await body());
    const { acme } = await ids();
    const design = acme.projects.find((p: any) => p.name === 'Site').tasks.find((t: any) => t.name === 'Design');
    const reportQ = q({ period: 'week', date: '2026-12-09', tz: 'UTC', includeTasks: 'true' });
    const before = (await c.req('GET', '/api/reports' + reportQ)).body;
    expect(before.totals).toEqual({ minutes: 435, revenue: 620, billed: 500, unbilled: 120 });
    const invBefore = (await c.req('GET', '/api/invoices/1')).body;

    expect((await c.req('PATCH', `/api/tasks/${design.id}`, { hourlyRate: 200 })).body.hourlyRate).toBe(200);

    expect((await c.req('GET', '/api/invoices/1')).body).toEqual(invBefore);
    expect((await c.req('GET', '/api/reports' + reportQ)).body).toEqual(before);
    const billedEntry = (await c.req('GET', '/api/entries')).body.entries.find((e: any) => e.task === 'Design' && e.status === 'billed');
    expect(billedEntry).toMatchObject({ hourlyRate: 100 });

    // a new entry after the change uses the new rate and is unbilled
    await addEntry(c, '2026-12-11T10:00:00Z', '2026-12-11T11:00:00Z', { hourlyRate: undefined });
    const after = (await c.req('GET', '/api/reports' + reportQ)).body;
    expect(after.totals).toEqual({ minutes: 495, revenue: 820, billed: 500, unbilled: 320 });
    const inv2 = await c.req('POST', '/api/invoices', await body());
    expect(inv2.body.lines).toMatchObject([{ rate: 200, amount: 200 }]);
  });

  it('status filter splits billed and unbilled', async () => {
    await seedWeek();
    await c.req('POST', '/api/invoices', await body());
    const base = { period: 'week', date: '2026-12-09', tz: 'UTC' };
    const billed = (await c.req('GET', '/api/reports' + q({ ...base, status: 'billed' }))).body;
    expect(billed.totals).toEqual({ minutes: 345, revenue: 500, billed: 500, unbilled: 0 });
    expect(billed.clients.map((x: any) => x.name)).toEqual(['Acme']);
    const unbilled = (await c.req('GET', '/api/reports' + q({ ...base, status: 'unbilled' }))).body;
    expect(unbilled.totals).toEqual({ minutes: 90, revenue: 120, billed: 0, unbilled: 120 });
  });
});

describe('billing locks', () => {
  it('billed entries cannot be edited or deleted; the billable flag is locked', async () => {
    await seedWeek();
    const { acme } = await ids();
    await c.req('POST', '/api/invoices', { clientId: acme.id, ...week() });
    const entries = (await c.req('GET', '/api/entries')).body.entries;
    const billed = entries.find((e: any) => e.status === 'billed');
    const upd = await c.req('PATCH', `/api/entries/${billed.id}`, { endAt: '2026-12-31T00:00:00Z' });
    expect(upd.status).toBe(409);
    expect(upd.body.error.code).toBe('ALREADY_BILLED');
    const del = await c.req('DELETE', `/api/entries/${billed.id}`);
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('ALREADY_BILLED');

    const design = acme.projects.find((p: any) => p.name === 'Site').tasks.find((t: any) => t.name === 'Design');
    const flag = await c.req('PATCH', `/api/tasks/${design.id}`, { billable: false });
    expect(flag.status).toBe(409);
    expect(flag.body.error.code).toBe('ALREADY_BILLED');
    // via an entry that tries to flip the flag
    const viaEntry = await c.req('POST', '/api/entries', {
      client: 'Acme', project: 'Site', task: 'Design', billable: false,
      startAt: '2026-12-12T09:00:00Z', endAt: '2026-12-12T10:00:00Z',
    });
    expect(viaEntry.status).toBe(409);
    // a task without billed entries can change flag
    const kick = acme.projects.find((p: any) => p.name === 'Site').tasks.find((t: any) => t.name === 'Kickoff');
    expect((await c.req('PATCH', `/api/tasks/${kick.id}`, { billable: true, hourlyRate: 60 })).status).toBe(200);
    // rate may still change on a task with billed entries
    expect((await c.req('PATCH', `/api/tasks/${design.id}`, { hourlyRate: 150 })).status).toBe(200);
    // unbilled entries remain editable
    const un = entries.find((e: any) => e.status === 'unbilled' && e.client === 'Beta');
    expect((await c.req('PATCH', `/api/entries/${un.id}`, { endAt: '2026-12-11T10:00:00Z' })).status).toBe(200);
  });
});

describe('seed script data', () => {
  it('loads the mockup data set', async () => {
    seed(c.db);
    const { clients } = (await c.req('GET', '/api/lookups')).body;
    expect(clients.map((x: any) => x.name)).toEqual(['Alder and Finch', 'Harbor Legal', 'Northwind Studio']);
    const rates = clients.flatMap((x: any) => x.projects.flatMap((p: any) => p.tasks.map((t: any) => [t.name, t.billable, t.hourlyRate])));
    expect(rates).toContainEqual(['Kickoff call', false, null]);
    expect(rates.filter((r: any) => r[1]).map((r: any) => r[2]).sort()).toEqual([70, 75, 85, 90]);
    const rep = (await c.req('GET', '/api/reports' + q({ period: 'week', date: '2026-12-10', tz: 'UTC' }))).body;
    expect(rep.totals.billed).toBeGreaterThan(0);
    expect(rep.totals.unbilled).toBeGreaterThan(0);
    expect((await c.req('GET', '/api/invoices')).body.invoices).toHaveLength(2);
  });
});
