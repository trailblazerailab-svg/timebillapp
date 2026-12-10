import { describe, expect, it } from 'vitest';
import { durationMinutes, durationMs, unionMs } from '../src/lib/duration';
import { amountFor, round2 } from '../src/lib/money';
import { breakIntervalsUpTo, phaseAt, pomodoroBlocks } from '../src/lib/pomodoro';
import { localDate, periodFor, tzOffsetMs } from '../src/lib/period';
import { activeMsAt, computeTimer, pomodoroBreakSpans } from '../src/lib/timer';

describe('duration', () => {
  it('is end minus start without breaks', () => {
    expect(durationMinutes('2026-12-07T09:00:00.000Z', '2026-12-07T11:30:00.000Z')).toBe(150);
  });
  it('subtracts breaks and pauses', () => {
    const segs = [
      { startAt: '2026-12-07T09:25:00.000Z', endAt: '2026-12-07T09:30:00.000Z' },
      { startAt: '2026-12-07T10:00:00.000Z', endAt: '2026-12-07T10:10:00.000Z' },
    ];
    expect(durationMinutes('2026-12-07T09:00:00.000Z', '2026-12-07T11:00:00.000Z', segs)).toBe(105);
  });
  it('does not double count overlapping segments and clips to the entry', () => {
    const segs = [
      { startAt: '2026-12-07T08:00:00.000Z', endAt: '2026-12-07T09:10:00.000Z' }, // 10 min inside
      { startAt: '2026-12-07T09:05:00.000Z', endAt: '2026-12-07T09:20:00.000Z' }, // overlaps previous
    ];
    expect(unionMs(segs, Date.parse('2026-12-07T09:00:00Z'), Date.parse('2026-12-07T10:00:00Z'))).toBe(20 * 60000);
    expect(durationMs('2026-12-07T09:00:00.000Z', '2026-12-07T10:00:00.000Z', segs)).toBe(40 * 60000);
  });
  it('is zero for non-positive ranges', () => {
    expect(durationMs('2026-12-07T10:00:00.000Z', '2026-12-07T09:00:00.000Z')).toBe(0);
  });
});

describe('money', () => {
  it('rounds to 2 decimals', () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(2.675)).toBe(2.68);
    expect(round2(10)).toBe(10);
    expect(amountFor(20 * 60000, 85)).toBe(28.33);
    expect(amountFor(60000, null)).toBe(0);
  });
});

describe('pomodoro', () => {
  it('builds work/break blocks in active time', () => {
    const b = pomodoroBlocks({ totalMin: 60, workMin: 25, breakMin: 5 });
    expect(b.map((x) => [x.kind, x.startSec / 60, x.endSec / 60])).toEqual([
      ['work', 0, 25],
      ['break', 25, 30],
      ['work', 30, 55],
      ['break', 55, 60],
    ]);
  });
  it('clips the last block and has no trailing break when total ends on work', () => {
    const b = pomodoroBlocks({ totalMin: 50, workMin: 25, breakMin: 5 });
    expect(b.map((x) => [x.kind, x.endSec / 60])).toEqual([
      ['work', 25],
      ['break', 30],
      ['work', 50],
    ]);
    expect(pomodoroBlocks({ totalMin: 25, workMin: 25, breakMin: 5 })).toHaveLength(1);
  });
  it('reports the phase at a point in active time', () => {
    const plan = { totalMin: 60, workMin: 25, breakMin: 5 };
    expect(phaseAt(plan, 0)).toEqual({ phase: 'work', phaseIndex: 1, phaseRemainingSeconds: 1500 });
    expect(phaseAt(plan, 1500)).toEqual({ phase: 'break', phaseIndex: 1, phaseRemainingSeconds: 300 });
    expect(phaseAt(plan, 1800)).toEqual({ phase: 'work', phaseIndex: 2, phaseRemainingSeconds: 1500 });
    expect(phaseAt(plan, 99999)).toEqual({ phase: 'break', phaseIndex: 2, phaseRemainingSeconds: 0 });
  });
  it('materialises started breaks only, clipping an in-progress break', () => {
    const plan = { totalMin: 120, workMin: 25, breakMin: 5 };
    expect(breakIntervalsUpTo(plan, 1400)).toEqual([]);
    expect(breakIntervalsUpTo(plan, 1650)).toEqual([[1500, 1650]]);
    expect(breakIntervalsUpTo(plan, 1800 + 1500 + 100)).toEqual([
      [1500, 1800],
      [3300, 3400],
    ]);
  });
});

describe('timer math', () => {
  it('excludes closed and open pauses from active time', () => {
    const pauses = [
      { startAt: '2026-12-11T09:10:00.000Z', endAt: '2026-12-11T09:20:00.000Z' },
      { startAt: '2026-12-11T09:30:00.000Z', endAt: null },
    ];
    const now = Date.parse('2026-12-11T09:50:00Z');
    expect(activeMsAt('2026-12-11T09:00:00.000Z', pauses, now)).toBe(20 * 60000); // 10 + 10
  });
  it('computes finished and remaining for open-ended and intended timers', () => {
    const base = { startedAt: '2026-12-11T09:00:00.000Z', pauses: [], pomodoro: null };
    const c = computeTimer({ ...base, intendedMin: 30 }, Date.parse('2026-12-11T09:10:00Z'));
    expect(c.remainingSeconds).toBe(1200);
    expect(c.finished).toBe(false);
    expect(computeTimer({ ...base, intendedMin: 30 }, Date.parse('2026-12-11T09:31:00Z')).finished).toBe(true);
    expect(computeTimer({ ...base, intendedMin: null }, Date.parse('2026-12-11T09:31:00Z')).remainingSeconds).toBeNull();
  });
  it('splits break spans around pauses', () => {
    // 09:00 start, pause 09:10-09:20, stop 09:40. Active break 1500-1800s => wall 09:35-09:40
    const spans = pomodoroBreakSpans(
      '2026-12-11T09:00:00.000Z',
      [{ startAt: '2026-12-11T09:10:00.000Z', endAt: '2026-12-11T09:20:00.000Z' }],
      Date.parse('2026-12-11T09:40:00Z'),
      { totalMin: 60, workMin: 25, breakMin: 5 },
    );
    expect(spans).toEqual([{ startAt: '2026-12-11T09:35:00.000Z', endAt: '2026-12-11T09:40:00.000Z' }]);
    // break straddling a pause is split in two
    const split = pomodoroBreakSpans(
      '2026-12-11T09:00:00.000Z',
      [{ startAt: '2026-12-11T09:27:00.000Z', endAt: '2026-12-11T09:32:00.000Z' }],
      Date.parse('2026-12-11T09:45:00Z'),
      { totalMin: 60, workMin: 25, breakMin: 5 },
    );
    expect(split).toEqual([
      { startAt: '2026-12-11T09:25:00.000Z', endAt: '2026-12-11T09:27:00.000Z' },
      { startAt: '2026-12-11T09:32:00.000Z', endAt: '2026-12-11T09:35:00.000Z' },
    ]);
  });
});

describe('periods', () => {
  it('week starts on Monday (UTC)', () => {
    const p = periodFor('week', '2026-12-13', 'UTC'); // a Sunday
    expect([p.start, p.end]).toEqual(['2026-12-07', '2026-12-13']);
    expect(p.label).toBe('Mon 7 Dec to Sun 13 Dec 2026');
    expect(p.fromUtc).toBe('2026-12-07T00:00:00.000Z');
    expect(p.toUtc).toBe('2026-12-14T00:00:00.000Z');
    expect(periodFor('week', '2026-12-07', 'UTC').start).toBe('2026-12-07');
  });
  it('month covers the whole month, including leap February', () => {
    const p = periodFor('month', '2026-12-11', 'UTC');
    expect([p.start, p.end, p.label]).toEqual(['2026-12-01', '2026-12-31', 'December 2026']);
    expect(periodFor('month', '2028-02-10', 'UTC').end).toBe('2028-02-29');
  });
  it('week spanning a year end labels both years', () => {
    expect(periodFor('week', '2026-12-31', 'UTC').label).toBe('Mon 28 Dec 2026 to Sun 3 Jan 2027');
  });
  it('uses the local midnight in the zone', () => {
    const ny = periodFor('week', '2026-12-09', 'America/New_York');
    expect(ny.fromUtc).toBe('2026-12-07T05:00:00.000Z');
    expect(ny.toUtc).toBe('2026-12-14T05:00:00.000Z');
    const syd = periodFor('month', '2026-12-09', 'Australia/Sydney');
    expect(syd.fromUtc).toBe('2026-11-30T13:00:00.000Z'); // UTC+11 in December
  });
  it('handles DST changes inside the period', () => {
    // US DST ended 2026-11-01: Nov starts at UTC-4, Dec at UTC-5
    const nov = periodFor('month', '2026-11-15', 'America/New_York');
    expect(nov.fromUtc).toBe('2026-11-01T04:00:00.000Z');
    expect(nov.toUtc).toBe('2026-12-01T05:00:00.000Z');
  });
  it('localDate and offsets', () => {
    expect(localDate('2026-12-07T04:30:00Z', 'America/New_York')).toBe('2026-12-06');
    expect(localDate('2026-12-07T05:30:00Z', 'America/New_York')).toBe('2026-12-07');
    expect(tzOffsetMs(Date.parse('2026-12-07T00:00:00Z'), 'Asia/Kolkata')).toBe(19800000);
  });
  it('rejects bad input', () => {
    expect(() => periodFor('week', '2026-13-40', 'UTC')).toThrow();
    expect(() => periodFor('week', '2026-12-01', 'Nope/Zone')).toThrow();
  });
});
