import { breakIntervalsUpTo, phaseAt, type PomodoroPlanLike } from './pomodoro.js';

export interface PauseRow {
  startAt: string;
  endAt: string | null;
}

export interface TimerCore {
  startedAt: string;
  pauses: PauseRow[];
  intendedMin: number | null;
  pomodoro: PomodoroPlanLike | null;
}

/** Active time in ms at `nowMs`: wall time minus pauses (an open pause runs to now). */
export function activeMsAt(startedAt: string, pauses: PauseRow[], nowMs: number): number {
  const start = Date.parse(startedAt);
  let paused = 0;
  for (const p of pauses) {
    const a = Math.max(Date.parse(p.startAt), start);
    const b = Math.min(p.endAt ? Date.parse(p.endAt) : nowMs, nowMs);
    if (b > a) paused += b - a;
  }
  return Math.max(0, nowMs - start - paused);
}

export interface TimerComputed {
  activeSeconds: number;
  phase: 'work' | 'break' | null;
  phaseIndex: number;
  phaseRemainingSeconds: number | null;
  remainingSeconds: number | null;
  finished: boolean;
}

export function computeTimer(t: TimerCore, nowMs: number): TimerComputed {
  const activeSeconds = Math.floor(activeMsAt(t.startedAt, t.pauses, nowMs) / 1000);
  const intended = t.pomodoro ? t.pomodoro.totalMin : t.intendedMin;
  const remainingSeconds = intended == null ? null : Math.max(0, Math.ceil(intended * 60 - activeSeconds));
  const finished = intended != null && activeSeconds >= intended * 60;
  if (!t.pomodoro) {
    return { activeSeconds, phase: null, phaseIndex: 0, phaseRemainingSeconds: null, remainingSeconds, finished };
  }
  const ph = phaseAt(t.pomodoro, activeSeconds);
  return {
    activeSeconds,
    phase: ph.phase,
    phaseIndex: ph.phaseIndex,
    phaseRemainingSeconds: ph.phaseRemainingSeconds,
    remainingSeconds,
    finished,
  };
}

/**
 * Convert break intervals in active time (seconds) to wall-clock intervals,
 * splitting around pauses so a break never overlaps a pause segment.
 * `endMs` is the stop time; pauses must be closed.
 */
export function activeToWallSpans(
  startedAt: string,
  pauses: { startAt: string; endAt: string }[],
  endMs: number,
  activeIntervals: [number, number][],
): { startAt: string; endAt: string }[] {
  const start = Date.parse(startedAt);
  // running (non-paused) wall intervals with their active-time offset
  const running: { ws: number; we: number; as: number }[] = [];
  let cursor = start;
  let activeAcc = 0;
  const sorted = [...pauses].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  for (const p of sorted) {
    const ps = Math.max(Date.parse(p.startAt), cursor);
    const pe = Math.min(Date.parse(p.endAt), endMs);
    if (pe <= ps) continue;
    if (ps > cursor) {
      running.push({ ws: cursor, we: ps, as: activeAcc });
      activeAcc += ps - cursor;
    }
    cursor = pe;
  }
  if (endMs > cursor) running.push({ ws: cursor, we: endMs, as: activeAcc });

  const out: { startAt: string; endAt: string }[] = [];
  for (const [a, b] of activeIntervals) {
    const aMs = a * 1000;
    const bMs = b * 1000;
    for (const r of running) {
      const rAEnd = r.as + (r.we - r.ws);
      const lo = Math.max(aMs, r.as);
      const hi = Math.min(bMs, rAEnd);
      if (hi > lo) {
        out.push({
          startAt: new Date(r.ws + (lo - r.as)).toISOString(),
          endAt: new Date(r.ws + (hi - r.as)).toISOString(),
        });
      }
    }
  }
  return out;
}

export function pomodoroBreakSpans(
  startedAt: string,
  pauses: { startAt: string; endAt: string }[],
  endMs: number,
  plan: PomodoroPlanLike,
) {
  const activeMs = activeMsAt(startedAt, pauses, endMs);
  return activeToWallSpans(startedAt, pauses, endMs, breakIntervalsUpTo(plan, activeMs / 1000));
}
