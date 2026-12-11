import type { Invoice, InvoiceLine, InvoicePreview, InvoiceRequest, InvoicesResponse } from '@timebill/shared';
import { all, get, run, tx, type Db } from '../db.js';
import { AppError } from '../errors.js';
import { msToMinutes, round2 } from '../lib/money.js';
import { periodFor } from '../lib/period.js';
import { loadEntryRows } from './entries.js';
import { projectFilter } from './reports.js';

function select(db: Db, req: InvoiceRequest) {
  const client = get<{ id: number; name: string }>(db, 'SELECT id, name FROM client WHERE id = ?', req.clientId);
  if (!client) throw new AppError('NOT_FOUND', 'Client not found');
  const per = periodFor(req.period, req.date, req.tz);
  const filter = projectFilter(req.projects);
  const rows = loadEntryRows(db, { fromUtc: per.fromUtc, toUtc: per.toUtc, clientId: req.clientId })
    .filter((r) => r.entry.status === 'unbilled' && r.entry.billable && r.entry.hourlyRate != null)
    .filter((r) => !filter || filter.has(`${r.entry.clientId}:${r.entry.projectId}`))
    .sort((a, b) => a.entry.startAt.localeCompare(b.entry.startAt) || a.entry.id - b.entry.id);
  const lines: (InvoiceLine & { ms: number })[] = rows.map((r) => ({
    entryId: r.entry.id,
    project: r.entry.project,
    task: r.entry.task,
    startAt: r.entry.startAt,
    minutes: r.entry.minutes,
    rate: r.entry.hourlyRate!,
    amount: r.entry.amount,
    ms: r.ms,
  }));
  return { client, per, lines };
}

export function previewInvoice(db: Db, req: InvoiceRequest, currency: string): InvoicePreview {
  const { client, per, lines } = select(db, req);
  return {
    clientId: client.id,
    client: client.name,
    periodStart: per.start,
    periodEnd: per.end,
    currency,
    lines: lines.map(({ ms: _ms, ...l }) => l),
    total: round2(lines.reduce((s, l) => s + l.amount, 0)),
  };
}

/** One transaction: select, snapshot rates, write lines, mark entries billed. */
export function createInvoice(db: Db, req: InvoiceRequest, now: Date, currency: string): Invoice {
  const id = tx(db, () => {
    const { client, per, lines } = select(db, req);
    if (lines.length === 0) throw new AppError('NOTHING_TO_INVOICE', 'There are no unbilled billable entries to invoice');
    const total = round2(lines.reduce((s, l) => s + l.amount, 0));
    const invId = run(
      db,
      'INSERT INTO invoice (number, client_id, created_at, period_start, period_end, total) VALUES (?, ?, ?, ?, ?, ?)',
      `TMP-${now.getTime()}`,
      client.id,
      now.toISOString(),
      per.start,
      per.end,
      total,
    );
    db.prepare('UPDATE invoice SET number = ? WHERE id = ?').run(`INV-${String(invId).padStart(4, '0')}`, invId);
    for (const l of lines) {
      run(
        db,
        'INSERT INTO invoice_line (invoice_id, time_entry_id, minutes, rate_snapshot, amount) VALUES (?, ?, ?, ?, ?)',
        invId,
        l.entryId,
        msToMinutes(l.ms),
        l.rate,
        l.amount,
      );
      const changed = db
        .prepare("UPDATE time_entry SET status = 'billed', invoice_id = ? WHERE id = ? AND status = 'unbilled'")
        .run(invId, l.entryId).changes;
      if (changed !== 1) throw new AppError('CONFLICT', 'An entry changed while invoicing');
    }
    return invId;
  });
  return getInvoice(db, id, currency);
}

interface InvRow {
  id: number;
  number: string;
  client_id: number;
  client_name: string;
  created_at: string;
  period_start: string;
  period_end: string;
  total: number;
}
const INV_SQL = `SELECT i.id, i.number, i.client_id, c.name AS client_name, i.created_at, i.period_start, i.period_end, i.total
                 FROM invoice i JOIN client c ON c.id = i.client_id`;

function head(r: InvRow, currency: string): Omit<Invoice, 'lines'> {
  return {
    id: r.id,
    number: r.number,
    clientId: r.client_id,
    client: r.client_name,
    periodStart: r.period_start,
    periodEnd: r.period_end,
    currency,
    total: r.total,
    createdAt: r.created_at,
  };
}

export function listInvoices(db: Db, currency: string): InvoicesResponse {
  return { invoices: all<InvRow>(db, `${INV_SQL} ORDER BY i.id DESC`).map((r) => head(r, currency)) };
}

export function getInvoice(db: Db, id: number, currency: string): Invoice {
  const r = get<InvRow>(db, `${INV_SQL} WHERE i.id = ?`, id);
  if (!r) throw new AppError('NOT_FOUND', 'Invoice not found');
  const lines = all<{ entry_id: number; project: string; task: string; start_at: string; minutes: number; rate: number; amount: number }>(
    db,
    `SELECT l.time_entry_id AS entry_id, p.name AS project, t.name AS task, e.start_at, l.minutes, l.rate_snapshot AS rate, l.amount
     FROM invoice_line l JOIN time_entry e ON e.id = l.time_entry_id JOIN task t ON t.id = e.task_id
     JOIN project p ON p.id = t.project_id WHERE l.invoice_id = ? ORDER BY e.start_at, e.id`,
    id,
  ).map((l) => ({ entryId: l.entry_id, project: l.project, task: l.task, startAt: l.start_at, minutes: l.minutes, rate: l.rate, amount: l.amount }));
  return { ...head(r, currency), lines };
}
