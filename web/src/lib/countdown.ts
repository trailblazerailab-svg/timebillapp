import type { ActiveTimer, TimerPhase } from '@timebill/shared';
import { phaseAt } from './pomodoro';

export interface TimerDisplay {
  activeSeconds: number;
  phase: TimerPhase | null;
  phaseIndex: number;
  /** Seconds left in the current phase (pomodoro) or null. */
  phaseRemainingSeconds: number | null;
  phaseSeconds: number | null;
  /** Seconds left of the intended duration, null when open-ended. */
  remainingSeconds: number | null;
  finished: boolean;
}

/**
 * Local countdown from the last server snapshot. A running timer advances by the
 * wall time since the snapshot arrived; a paused timer stays frozen.
 */
export function computeDisplay(timer: ActiveTimer, receivedAtMs: number, nowMs: number): TimerDisplay {
  const delta = timer.status === 'running' ? Math.max(0, (nowMs - receivedAtMs) / 1000) : 0;
  const activeSeconds = timer.activeSeconds + delta;
  const intended = timer.intendedMin != null ? timer.intendedMin * 60 : null;
  const remainingSeconds = intended != null ? Math.max(0, intended - activeSeconds) : null;
  const finished = timer.finished || (intended != null && activeSeconds >= intended);

  if (timer.pomodoro) {
    const p = phaseAt(activeSeconds, timer.pomodoro);
    return {
      activeSeconds,
      phase: p.phase,
      phaseIndex: p.index,
      phaseRemainingSeconds: p.remainingSeconds,
      phaseSeconds: p.phaseSeconds,
      remainingSeconds,
      finished: finished || p.finished,
    };
  }
  return {
    activeSeconds,
    phase: null,
    phaseIndex: 0,
    phaseRemainingSeconds: null,
    phaseSeconds: null,
    remainingSeconds,
    finished,
  };
}

/** Text for the ring label: "Work 1", "Break", "Focus", "Elapsed", "Finished". */
export function phaseLabel(d: TimerDisplay, hasIntended: boolean): string {
  if (d.finished) return 'Finished';
  if (d.phase === 'work') return `Work ${d.phaseIndex}`;
  if (d.phase === 'break') return 'Break';
  return hasIntended ? 'Focus' : 'Elapsed';
}

/** Seconds shown in the ring and the 0..1 progress of what the ring is counting. */
export function ringValues(d: TimerDisplay, intendedMin: number | null): { seconds: number; progress: number } {
  if (d.phaseRemainingSeconds != null && d.phaseSeconds) {
    return { seconds: d.phaseRemainingSeconds, progress: 1 - d.phaseRemainingSeconds / d.phaseSeconds };
  }
  if (d.remainingSeconds != null && intendedMin) {
    return { seconds: d.remainingSeconds, progress: 1 - d.remainingSeconds / (intendedMin * 60) };
  }
  return { seconds: d.activeSeconds, progress: 0 };
}
