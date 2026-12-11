import type { ActiveTimer, BreakSegment, StartTimerRequest, StopTimerResponse } from '@timebill/shared';
import { all, get, run, tx, type Db } from '../db.js';
import { AppError } from '../errors.js';
import { computeTimer, pomodoroBreakSpans } from '../lib/timer.js';
import { resolveTask } from './catalog.js';
import { getEntry, insertEntry } from './entries.js';

interface TimerRaw {
  task_id: number;
  started_at: string;
  intended_min: number | null;
  pomodoro_total_min: number | null;
  pomodoro_work_min: number | null;
  pomodoro_break_min: number | null;
  task_name: string;
  billable: number;
  hourly_rate: number | null;
  project_name: string;
  client_name: string;
}

function loadRaw(db: Db): TimerRaw | undefined {
  return get<TimerRaw>(
    db,
    `SELECT a.task_id, a.started_at, a.intended_min, a.pomodoro_total_min, a.pomodoro_work_min, a.pomodoro_break_min,
            t.name AS task_name, t.billable, t.hourly_rate, p.name AS project_name, c.name AS client_name
     FROM active_timer a JOIN task t ON t.id = a.task_id JOIN project p ON p.id = t.project_id
     JOIN client c ON c.id = p.client_id WHERE a.id = 1`,
  );
}

function loadPauses(db: Db): { id: number; startAt: string; endAt: string | null }[] {
  return all<{ id: number; start_at: string; end_at: string | null }>(db, 'SELECT id, start_at, end_at FROM timer_pause ORDER BY id').map(
    (p) => ({ id: p.id, startAt: p.start_at, endAt: p.end_at }),
  );
}

export function getTimer(db: Db, now: Date): ActiveTimer | null {
  const raw = loadRaw(db);
  if (!raw) return null;
  const pauses = loadPauses(db).map(({ startAt, endAt }) => ({ startAt, endAt }));
  const pomodoro =
    raw.pomodoro_total_min != null
      ? { totalMin: raw.pomodoro_total_min, workMin: raw.pomodoro_work_min!, breakMin: raw.pomodoro_break_min! }
      : null;
  const intendedMin = pomodoro ? pomodoro.totalMin : raw.intended_min;
  const c = computeTimer({ startedAt: raw.started_at, pauses, intendedMin, pomodoro }, now.getTime());
  const open = pauses.some((p) => p.endAt === null);
  return {
    client: raw.client_name,
    project: raw.project_name,
    task: raw.task_name,
    billable: raw.billable === 1,
    hourlyRate: raw.hourly_rate,
    startedAt: raw.started_at,
    status: open ? 'paused' : 'running',
    intendedMin,
    pomodoro,
    pauses,
    serverNow: now.toISOString(),
    ...c,
  };
}

function requireTimer(db: Db): TimerRaw {
  const raw = loadRaw(db);
  if (!raw) throw new AppError('NO_TIMER', 'No timer is running');
  return raw;
}

export function startTimer(db: Db, req: StartTimerRequest, now: Date): ActiveTimer {
  tx(db, () => {
    if (get(db, 'SELECT 1 AS x FROM active_timer WHERE id = 1')) {
      throw new AppError('TIMER_ACTIVE', 'A timer is already running');
    }
    const task = resolveTask(db, req);
    const pomodoro = req.pomodoro ?? null;
    const intended = pomodoro ? pomodoro.totalMin : (req.intendedMin ?? null);
    db.prepare('DELETE FROM timer_pause').run();
    run(
      db,
      `INSERT INTO active_timer (id, task_id, started_at, intended_min, pomodoro_total_min, pomodoro_work_min, pomodoro_break_min)
       VALUES (1, ?, ?, ?, ?, ?, ?)`,
      task.id,
      now.toISOString(),
      intended,
      pomodoro?.totalMin ?? null,
      pomodoro?.workMin ?? null,
      pomodoro?.breakMin ?? null,
    );
  });
  return getTimer(db, now)!;
}

export function pauseTimer(db: Db, now: Date): ActiveTimer {
  tx(db, () => {
    const raw = requireTimer(db);
    if (loadPauses(db).some((p) => p.endAt === null)) throw new AppError('CONFLICT', 'The timer is already paused');
    const at = new Date(Math.max(now.getTime(), Date.parse(raw.started_at))).toISOString();
    run(db, 'INSERT INTO timer_pause (start_at, end_at) VALUES (?, NULL)', at);
  });
  return getTimer(db, now)!;
}

export function resumeTimer(db: Db, now: Date): ActiveTimer {
  tx(db, () => {
    requireTimer(db);
    const open = loadPauses(db).find((p) => p.endAt === null);
    if (!open) throw new AppError('CONFLICT', 'The timer is not paused');
    const at = new Date(Math.max(now.getTime(), Date.parse(open.startAt))).toISOString();
    db.prepare('UPDATE timer_pause SET end_at = ? WHERE id = ?').run(at, open.id);
  });
  return getTimer(db, now)!;
}

/**
 * Stop and save. If stopped while paused, the entry ends where the pause began
 * (the open pause is dropped). Pauses become 'pause' segments and, for
 * Pomodoro timers, break blocks that have started become 'break' segments.
 */
export function stopTimer(db: Db, now: Date): StopTimerResponse {
  const id = tx(db, () => {
    const raw = requireTimer(db);
    const pauses = loadPauses(db);
    let endMs = Math.max(now.getTime(), Date.parse(raw.started_at));
    const open = pauses.find((p) => p.endAt === null);
    if (open) endMs = Math.max(Date.parse(open.startAt), Date.parse(raw.started_at));
    const closed = pauses
      .filter((p) => p.endAt !== null)
      .map((p) => ({ startAt: p.startAt, endAt: p.endAt! }))
      .filter((p) => Date.parse(p.endAt) > Date.parse(p.startAt) && Date.parse(p.startAt) < endMs)
      .map((p) => ({ startAt: p.startAt, endAt: new Date(Math.min(Date.parse(p.endAt), endMs)).toISOString() }));

    const segments: BreakSegment[] = closed.map((p) => ({ kind: 'pause', ...p }));
    let pw: number | null = null;
    let pb: number | null = null;
    if (raw.pomodoro_total_min != null) {
      pw = raw.pomodoro_work_min;
      pb = raw.pomodoro_break_min;
      const spans = pomodoroBreakSpans(raw.started_at, closed, endMs, {
        totalMin: raw.pomodoro_total_min,
        workMin: raw.pomodoro_work_min!,
        breakMin: raw.pomodoro_break_min!,
      });
      for (const s of spans) segments.push({ kind: 'break', ...s });
    }
    segments.sort((a, b) => a.startAt.localeCompare(b.startAt));
    const entryId = insertEntry(db, {
      taskId: raw.task_id,
      startAt: raw.started_at,
      endAt: new Date(endMs).toISOString(),
      source: 'timer',
      pomodoroWorkMin: pw,
      pomodoroBreakMin: pb,
      segments,
      createdAt: now.toISOString(),
    });
    db.prepare('DELETE FROM active_timer').run();
    db.prepare('DELETE FROM timer_pause').run();
    return entryId;
  });
  return { entry: getEntry(db, id) };
}

export function discardTimer(db: Db): void {
  tx(db, () => {
    requireTimer(db);
    db.prepare('DELETE FROM active_timer').run();
    db.prepare('DELETE FROM timer_pause').run();
  });
}
