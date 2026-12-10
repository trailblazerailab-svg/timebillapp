export interface PomodoroPlanLike {
  totalMin: number;
  workMin: number;
  breakMin: number;
}

export interface Block {
  kind: 'work' | 'break';
  /** 1-based work block number (a break carries the number of the work block before it). */
  index: number;
  /** Active-time offsets in seconds, from timer start excluding pauses. */
  startSec: number;
  endSec: number;
}

/**
 * Schedule over ACTIVE time: work, break, work, break ... until the intended
 * total is used up. The last block is clipped to the total, and there is no
 * trailing break when the total ends exactly on a work block.
 */
export function pomodoroBlocks(plan: PomodoroPlanLike): Block[] {
  const total = plan.totalMin * 60;
  const work = plan.workMin * 60;
  const brk = plan.breakMin * 60;
  const blocks: Block[] = [];
  if (!(total > 0) || !(work > 0)) return blocks;
  let t = 0;
  let index = 0;
  while (t < total - 1e-9) {
    index += 1;
    const wEnd = Math.min(t + work, total);
    blocks.push({ kind: 'work', index, startSec: t, endSec: wEnd });
    t = wEnd;
    if (t >= total - 1e-9) break;
    if (!(brk > 0)) continue;
    const bEnd = Math.min(t + brk, total);
    blocks.push({ kind: 'break', index, startSec: t, endSec: bEnd });
    t = bEnd;
  }
  return blocks;
}

export interface PhaseInfo {
  phase: 'work' | 'break';
  phaseIndex: number;
  phaseRemainingSeconds: number;
}

/** Phase at `activeSec` of active time. After the schedule ends the last block stays current with 0 remaining. */
export function phaseAt(plan: PomodoroPlanLike, activeSec: number): PhaseInfo {
  const blocks = pomodoroBlocks(plan);
  if (blocks.length === 0) return { phase: 'work', phaseIndex: 1, phaseRemainingSeconds: 0 };
  for (const b of blocks) {
    if (activeSec < b.endSec) {
      return { phase: b.kind, phaseIndex: b.index, phaseRemainingSeconds: Math.ceil(b.endSec - Math.max(activeSec, b.startSec)) };
    }
  }
  const last = blocks[blocks.length - 1]!;
  return { phase: last.kind, phaseIndex: last.index, phaseRemainingSeconds: 0 };
}

/**
 * Break intervals (active-time seconds) that count when the timer is stopped
 * at `activeSec`: every break block that has started, with an in-progress
 * break clipped to the stop point.
 */
export function breakIntervalsUpTo(plan: PomodoroPlanLike, activeSec: number): [number, number][] {
  const out: [number, number][] = [];
  for (const b of pomodoroBlocks(plan)) {
    if (b.kind !== 'break' || b.startSec >= activeSec) continue;
    out.push([b.startSec, Math.min(b.endSec, activeSec)]);
  }
  return out;
}
