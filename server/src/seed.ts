/**
 * Seed sample data matching the approved dashboard mockup (week of 7-13 Dec 2026).
 *   npm run seed -w server            (refuses if the database already has data)
 *   npm run seed -w server -- --reset (wipes all data first)
 */
import { openDb, get, tx, type Db } from './db.js';
import { loadConfig } from './config.js';
import { resolveTask } from './services/catalog.js';
import { insertEntry } from './services/entries.js';
import { createInvoice } from './services/invoices.js';
import { pomodoroBreakSpans } from './lib/timer.js';

const d = (day: number, hhmm: string) => new Date(`2026-12-${String(day).padStart(2, '0')}T${hhmm}:00.000Z`).toISOString();

export function seed(db: Db): void {
  const currency = loadConfig().currency;
  tx(db, () => {
    const task = (client: string, project: string, name: string, billable: boolean, rate?: number) =>
      resolveTask(db, { client, project, task: name, billable, hourlyRate: rate }).id;
    const manual = (taskId: number, startAt: string, endAt: string) =>
      insertEntry(db, { taskId, startAt, endAt, source: 'manual', createdAt: startAt });

    const design = task('Northwind Studio', 'Website Redesign', 'Design', true, 85);
    const dev = task('Northwind Studio', 'Website Redesign', 'Development', true, 90);
    const kickoff = task('Northwind Studio', 'Website Redesign', 'Kickoff call', false);
    const research = task('Harbor Legal', 'Contract Portal', 'Research', true, 70);
    const logo = task('Alder and Finch', 'Brand Refresh', 'Logo concepts', true, 75);

    manual(design, d(7, '09:00'), d(7, '12:30'));
    manual(kickoff, d(7, '13:00'), d(7, '13:45'));
    manual(research, d(7, '14:00'), d(7, '17:00'));
    manual(dev, d(8, '09:00'), d(8, '13:00'));
    // Pomodoro timer entry: 25 min work / 5 min break over 150 minutes
    const start = d(8, '14:00');
    const end = d(8, '16:30');
    const breaks = pomodoroBreakSpans(start, [], Date.parse(end), { totalMin: 150, workMin: 25, breakMin: 5 });
    insertEntry(db, {
      taskId: logo,
      startAt: start,
      endAt: end,
      source: 'timer',
      pomodoroWorkMin: 25,
      pomodoroBreakMin: 5,
      segments: breaks.map((b) => ({ kind: 'break', ...b })),
      createdAt: start,
    });
    manual(research, d(9, '09:30'), d(9, '12:30'));
    manual(design, d(9, '13:30'), d(9, '15:00'));
    manual(dev, d(10, '09:00'), d(10, '12:00'));

    // Invoices raised on Thursday evening: Harbor Legal and Northwind Studio are billed.
    const req = (clientName: string) => ({
      clientId: get<{ id: number }>(db, 'SELECT id FROM client WHERE name = ?', clientName)!.id,
      period: 'week' as const,
      date: '2026-12-10',
      tz: 'UTC',
    });
    createInvoice(db, req('Harbor Legal'), new Date(d(10, '18:00')), currency);
    createInvoice(db, req('Northwind Studio'), new Date(d(10, '18:05')), currency);

    // Later entries stay unbilled.
    manual(dev, d(11, '09:00'), d(11, '11:30'));
    manual(logo, d(11, '13:00'), d(11, '15:00'));
    manual(logo, d(12, '10:00'), d(12, '12:00'));
  });
}

if (process.argv[1] && /seed\.[tj]s$/.test(process.argv[1])) {
  const db = openDb();
  const reset = process.argv.includes('--reset');
  if (get(db, 'SELECT 1 AS x FROM client LIMIT 1')) {
    if (!reset) {
      console.error('Database already has data. Run with --reset to wipe it first.');
      process.exit(1);
    }
    db.exec(
      'DELETE FROM timer_pause; DELETE FROM active_timer; DELETE FROM invoice_line; DELETE FROM break_segment; ' +
        'DELETE FROM time_entry; DELETE FROM invoice; DELETE FROM task; DELETE FROM project; DELETE FROM client;',
    );
  }
  seed(db);
  console.log('Seeded sample data.');
}
