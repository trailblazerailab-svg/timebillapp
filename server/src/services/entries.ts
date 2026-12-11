import type { BreakSegment, CreateManualEntryRequest, Entry, UpdateEntryRequest } from '@timebill/shared';
import { all, get, run, tx, type Db } from '../db.js';
import { AppError } from '../errors.js';
import { durationMs } from '../lib/duration.js';
import { amountFor, msToMinutes } from '../lib/money.js';
import { resolveTask } from './catalog.js';

export interface EntryRow {
  entry: Entry;
  /** Exact derived duration in ms (Entry.minutes is rounded). */
  ms: number;
}

interface Raw {
  id: number;
  task_id: number;
  task_name: string;
  billable: number;
  hourly_rate: number | null;
  project_id: number;
  project_name: string;
  client_id: number;
  client_name: string;
  start_at: string;
  end_at: string;
  source: 'timer' | 'manual';
  status: 'unbilled' | 'billed';
  invoice_id: number | null;
  rate_snapshot: number | null;
  line_amount: number | null;
}

export interface EntryFilter {
  ids?: number[];
  fromUtc?: string; // inclusive
  toUtc?: string; // exclusive
  clientId?: number;
}

const BASE = `
  SELECT e.id, e.task_id, t.name AS task_name, t.billable, t.hourly_rate,
         p.id AS project_id, p.name AS project_name, c.id AS client_id, c.name AS client_name,
         e.start_at, e.end_at, e.source, e.status, e.invoice_id,
         il.rate_snapshot, il.amount AS line_amount
  FROM time_entry e
  JOIN task t ON t.id = e.task_id
  JOIN project p ON p.id = t.project_id
  JOIN client c ON c.id = p.client_id
  LEFT JOIN invoice_line il ON il.time_entry_id = e.id`;

export function loadEntryRows(db: Db, f: EntryFilter = {}): EntryRow[] {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (f.ids) {
    if (f.ids.length === 0) return [];
    where.push(`e.id IN (${f.ids.map(() => '?').join(',')})`);
    params.push(...f.ids);
  }
  if (f.fromUtc) {
    where.push('e.start_at >= ?');
    params.push(f.fromUtc);
  }
  if (f.toUtc) {
    where.push('e.start_at < ?');
    params.push(f.toUtc);
  }
  if (f.clientId != null) {
    where.push('c.id = ?');
    params.push(f.clientId);
  }
  const sql = `${BASE} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY e.start_at DESC, e.id DESC`;
  const raws = all<Raw>(db, sql, ...params);
  if (raws.length === 0) return [];

  const segs = new Map<number, BreakSegment[]>();
  const segRows = all<{ eid: number; kind: 'break' | 'pause'; start_at: string; end_at: string }>(
    db,
    `SELECT time_entry_id AS eid, kind, start_at, end_at FROM break_segment
     WHERE time_entry_id IN (${raws.map(() => '?').join(',')}) ORDER BY start_at`,
    ...raws.map((r) => r.id),
  );
  for (const s of segRows) {
    const list = segs.get(s.eid) ?? [];
    list.push({ kind: s.kind, startAt: s.start_at, endAt: s.end_at });
    segs.set(s.eid, list);
  }

  return raws.map((r) => {
    const breaks = segs.get(r.id) ?? [];
    const ms = durationMs(r.start_at, r.end_at, breaks);
    const billable = r.billable === 1;
    const billed = r.status === 'billed';
    const rate = billed && r.rate_snapshot != null ? r.rate_snapshot : r.hourly_rate;
    const amount = !billable ? 0 : billed && r.line_amount != null ? r.line_amount : amountFor(ms, rate);
    const entry: Entry = {
      id: r.id,
      clientId: r.client_id,
      client: r.client_name,
      projectId: r.project_id,
      project: r.project_name,
      taskId: r.task_id,
      task: r.task_name,
      billable,
      hourlyRate: rate,
      startAt: r.start_at,
      endAt: r.end_at,
      source: r.source,
      breaks,
      minutes: msToMinutes(ms),
      amount,
      status: r.status,
      invoiceId: r.invoice_id,
    };
    return { entry, ms };
  });
}

export function getEntry(db: Db, id: number): Entry {
  const r = loadEntryRows(db, { ids: [id] })[0];
  if (!r) throw new AppError('NOT_FOUND', 'Entry not found');
  return r.entry;
}

export function listEntries(db: Db, f: Omit<EntryFilter, 'ids'>): Entry[] {
  return loadEntryRows(db, f).map((r) => r.entry);
}

export interface InsertEntry {
  taskId: number;
  startAt: string;
  endAt: string;
  source: 'timer' | 'manual';
  pomodoroWorkMin?: number | null;
  pomodoroBreakMin?: number | null;
  segments?: BreakSegment[];
  createdAt: string;
}

export function insertEntry(db: Db, e: InsertEntry): number {
  const id = run(
    db,
    `INSERT INTO time_entry (task_id, start_at, end_at, source, pomodoro_work_min, pomodoro_break_min, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    e.taskId,
    e.startAt,
    e.endAt,
    e.source,
    e.pomodoroWorkMin ?? null,
    e.pomodoroBreakMin ?? null,
    e.createdAt,
  );
  for (const s of e.segments ?? []) {
    run(db, 'INSERT INTO break_segment (time_entry_id, kind, start_at, end_at) VALUES (?, ?, ?, ?)', id, s.kind, s.startAt, s.endAt);
  }
  return id;
}

function checkRange(startAt: string, endAt: string) {
  if (!(Date.parse(endAt) > Date.parse(startAt))) {
    throw new AppError('VALIDATION', 'End must be after start');
  }
}

const hhmm = (iso: string) => new Date(iso).toISOString().slice(11, 16);

/** Rejects [startAt, endAt) if it overlaps any other entry (touching ends are fine). */
function assertNoOverlap(db: Db, startAt: string, endAt: string, excludeId: number | null): void {
  const s = new Date(startAt).toISOString();
  const e = new Date(endAt).toISOString();
  const clash = loadEntryRows(db).find((r) => r.entry.id !== excludeId && r.entry.startAt < e && r.entry.endAt > s);
  if (clash) {
    const c = clash.entry;
    throw new AppError(
      'CONFLICT',
      `Overlaps entry #${c.id} (${c.client} / ${c.project} / ${c.task}, ${hhmm(c.startAt)}-${hhmm(c.endAt)} UTC on ${c.startAt.slice(0, 10)})`,
    );
  }
}

export function createManualEntry(db: Db, req: CreateManualEntryRequest, now: Date): Entry {
  checkRange(req.startAt, req.endAt);
  return tx(db, () => {
    assertNoOverlap(db, req.startAt, req.endAt, null);
    const task = resolveTask(db, req);
    const id = insertEntry(db, {
      taskId: task.id,
      startAt: req.startAt,
      endAt: req.endAt,
      source: 'manual',
      createdAt: now.toISOString(),
    });
    return getEntry(db, id);
  });
}

export function updateEntry(db: Db, id: number, req: UpdateEntryRequest): Entry {
  return tx(db, () => {
    const cur = getEntry(db, id);
    if (cur.status === 'billed') throw new AppError('ALREADY_BILLED', 'Billed entries cannot be edited');
    const startAt = req.startAt ?? cur.startAt;
    const endAt = req.endAt ?? cur.endAt;
    checkRange(startAt, endAt);
    assertNoOverlap(db, startAt, endAt, id);
    const task = resolveTask(
      db,
      {
        client: req.client ?? cur.client,
        project: req.project ?? cur.project,
        task: req.task ?? cur.task,
        billable: req.billable,
        hourlyRate: req.hourlyRate,
      },
      // A brand-new task created by an edit inherits the entry's billable flag.
      req.billable ?? cur.billable,
    );
    db.prepare('UPDATE time_entry SET task_id = ?, start_at = ?, end_at = ? WHERE id = ?').run(task.id, startAt, endAt, id);
    return getEntry(db, id);
  });
}

export function deleteEntry(db: Db, id: number): void {
  tx(db, () => {
    const row = get<{ status: string }>(db, 'SELECT status FROM time_entry WHERE id = ?', id);
    if (!row) throw new AppError('NOT_FOUND', 'Entry not found');
    if (row.status === 'billed') throw new AppError('ALREADY_BILLED', 'Billed entries cannot be deleted');
    db.prepare('DELETE FROM time_entry WHERE id = ?').run(id);
  });
}
