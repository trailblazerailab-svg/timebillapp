export interface Segment {
  kind: 'work' | 'break';
  minutes: number;
}
export interface PomoPlan {
  totalMin: number;
  workMin: number;
  breakMin: number;
}

/** Work/break segments that fill the total time. The last segment is cut short to fit. */
export function buildSegments(totalMin: number, workMin: number, breakMin: number): Segment[] {
  const out: Segment[] = [];
  if (totalMin <= 0 || workMin <= 0) return out;
  let remaining = totalMin;
  while (remaining > 0) {
    const w = Math.min(workMin, remaining);
    out.push({ kind: 'work', minutes: w });
    remaining -= w;
    if (remaining > 0 && breakMin > 0) {
      const b = Math.min(breakMin, remaining);
      out.push({ kind: 'break', minutes: b });
      remaining -= b;
    }
  }
  return out;
}

export function summarize(segments: Segment[]) {
  const work = segments.filter((s) => s.kind === 'work');
  const brk = segments.filter((s) => s.kind === 'break');
  return {
    workBlocks: work.length,
    workMinutes: work.reduce((a, s) => a + s.minutes, 0),
    breakMinutes: brk.reduce((a, s) => a + s.minutes, 0),
  };
}

export interface PhaseInfo {
  phase: 'work' | 'break';
  /** 1-based work block number (for a break: the block just finished). */
  index: number;
  phaseSeconds: number;
  remainingSeconds: number;
  finished: boolean;
}

/** Which phase is active after `activeSeconds` of active (non-paused) time. */
export function phaseAt(activeSeconds: number, plan: PomoPlan): PhaseInfo {
  const segs = buildSegments(plan.totalMin, plan.workMin, plan.breakMin);
  let start = 0;
  let workIndex = 0;
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i]!;
    if (seg.kind === 'work') workIndex++;
    const len = seg.minutes * 60;
    const end = start + len;
    if (activeSeconds < end) {
      return { phase: seg.kind, index: workIndex, phaseSeconds: len, remainingSeconds: end - activeSeconds, finished: false };
    }
    start = end;
  }
  const last = segs[segs.length - 1];
  return {
    phase: last?.kind ?? 'work',
    index: workIndex,
    phaseSeconds: (last?.minutes ?? 0) * 60,
    remainingSeconds: 0,
    finished: true,
  };
}
