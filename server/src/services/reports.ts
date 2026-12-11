import type { ReportClient, ReportProject, ReportQuery, ReportResponse, ReportTask, Totals } from '@timebill/shared';
import type { Db } from '../db.js';
import { msToMinutes, round2 } from '../lib/money.js';
import { periodFor } from '../lib/period.js';
import { loadEntryRows, type EntryRow } from './entries.js';

interface Acc {
  ms: number;
  billed: number;
  unbilled: number;
}
const zero = (): Acc => ({ ms: 0, billed: 0, unbilled: 0 });

function add(a: Acc, r: EntryRow) {
  a.ms += r.ms;
  if (r.entry.billable) {
    if (r.entry.status === 'billed') a.billed += r.entry.amount;
    else a.unbilled += r.entry.amount;
  }
}
function totals(a: Acc): Totals {
  const billed = round2(a.billed);
  const unbilled = round2(a.unbilled);
  return { minutes: msToMinutes(a.ms), revenue: round2(billed + unbilled), billed, unbilled };
}

/** Parse "clientId:projectId" pairs into a set of "c:p" strings (null = no filter). */
export function projectFilter(projects?: string[]): Set<string> | null {
  if (!projects || projects.length === 0) return null;
  return new Set(projects);
}

export function buildReport(db: Db, q: ReportQuery, currency: string): ReportResponse {
  const per = periodFor(q.period, q.date, q.tz);
  const filter = projectFilter(q.projects);
  const status = q.status ?? 'all';
  const rows = loadEntryRows(db, { fromUtc: per.fromUtc, toUtc: per.toUtc }).filter((r) => {
    if (filter && !filter.has(`${r.entry.clientId}:${r.entry.projectId}`)) return false;
    if (status !== 'all' && r.entry.status !== status) return false;
    return true;
  });

  const grand = zero();
  const clients = new Map<number, { name: string; acc: Acc; projects: Map<number, { name: string; acc: Acc; tasks: Map<number, { name: string; billable: boolean; acc: Acc }> }> }>();
  for (const r of rows) {
    const e = r.entry;
    add(grand, r);
    let c = clients.get(e.clientId);
    if (!c) clients.set(e.clientId, (c = { name: e.client, acc: zero(), projects: new Map() }));
    add(c.acc, r);
    let p = c.projects.get(e.projectId);
    if (!p) c.projects.set(e.projectId, (p = { name: e.project, acc: zero(), tasks: new Map() }));
    add(p.acc, r);
    let t = p.tasks.get(e.taskId);
    if (!t) p.tasks.set(e.taskId, (t = { name: e.task, billable: e.billable, acc: zero() }));
    add(t.acc, r);
  }
  const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  const out: ReportClient[] = [...clients.entries()]
    .map(([clientId, c]) => {
      const projects: ReportProject[] = [...c.projects.entries()]
        .map(([projectId, p]) => {
          const proj: ReportProject = { projectId, name: p.name, ...totals(p.acc) };
          if (q.includeTasks) {
            proj.tasks = [...p.tasks.entries()]
              .map(([taskId, t]): ReportTask => ({ taskId, name: t.name, billable: t.billable, ...totals(t.acc) }))
              .sort(byName);
          }
          return proj;
        })
        .sort(byName);
      return { clientId, name: c.name, ...totals(c.acc), projects };
    })
    .sort(byName);

  return {
    period: q.period,
    start: per.start,
    end: per.end,
    label: per.label,
    currency,
    totals: totals(grand),
    clients: out,
  };
}
