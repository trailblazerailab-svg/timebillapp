import { describe, expect, it } from 'vitest';
import type { ActiveTimer, LookupsResponse } from '@timebill/shared';
import { formatClock, formatHours, formatMoney } from './format';
import { formatYmd, parseYmd, shiftAnchor } from './period';
import { buildSegments, phaseAt, summarize } from './pomodoro';
import { computeDisplay, phaseLabel, ringValues } from './countdown';
import { billableAmount, durationMinutes, toIso, validateEntry } from './entryForm';
import { clearAll, clientState, projectsParam, toggleClient, toggleProject } from './filters';
import { findTask, projectNames, taskNames } from './lookups';
import { LOOKUPS } from '../test/fetchMock';
import { reportQueryString } from '../api';

describe('format', () => {
  it('formats money, hours and clock', () => {
    expect(formatMoney(1234.5, '$')).toBe('$1,234.50');
    expect(formatMoney(0, '€')).toBe('€0.00');
    expect(formatHours(90)).toBe('1h 30m');
    expect(formatHours(45)).toBe('45m');
    expect(formatHours(120)).toBe('2h');
    expect(formatClock(1500)).toBe('25:00');
    expect(formatClock(1499.2)).toBe('25:00');
    expect(formatClock(59)).toBe('00:59');
    expect(formatClock(-3)).toBe('00:00');
  });
});

describe('period navigation', () => {
  it('moves weeks by 7 days', () => {
    expect(shiftAnchor('week', '2026-12-11', -1)).toBe('2026-12-04');
    expect(shiftAnchor('week', '2026-12-28', 1)).toBe('2027-01-04');
  });
  it('moves months keeping the day-of-month, clamped to the month length', () => {
    const today = '2026-12-11';
    expect(shiftAnchor('month', '2026-12-11', -1, today)).toBe('2026-11-11');
    expect(shiftAnchor('month', '2026-03-31', -1, today)).toBe('2026-02-28');
    expect(shiftAnchor('month', '2028-03-31', -1, '2028-12-01')).toBe('2028-02-29');
    expect(shiftAnchor('month', '2026-01-31', 1, today)).toBe('2026-02-28');
    expect(shiftAnchor('month', '2026-12-31', 1, today)).toBe('2027-01-31');
    expect(shiftAnchor('month', '2026-01-15', -1, today)).toBe('2025-12-15');
  });
  it('returns today when paging lands in the current month', () => {
    const today = '2026-12-11';
    expect(shiftAnchor('month', '2026-11-30', 1, today)).toBe(today);
    expect(shiftAnchor('month', '2027-01-11', -1, today)).toBe(today);
  });
  it('Weekly after paging months shows the week of the same day, or of today in the current month', () => {
    const today = '2026-12-11';
    let anchor = shiftAnchor('month', today, -1, today); // 11 Nov
    anchor = shiftAnchor('month', anchor, -1, today);    // 11 Oct
    expect(anchor).toBe('2026-10-11');                   // a Sunday: the week Mon 5 - Sun 11 Oct
    expect(shiftAnchor('week', anchor, 0, today)).toBe(anchor);
    anchor = shiftAnchor('month', anchor, 1, today);
    anchor = shiftAnchor('month', anchor, 1, today);
    expect(anchor).toBe(today);
  });
  it('round trips ymd', () => {
    expect(formatYmd(parseYmd('2026-02-09'))).toBe('2026-02-09');
  });
});

describe('pomodoro segments', () => {
  it('splits 60 min into 25/5 blocks and trims the last one', () => {
    const segs = buildSegments(60, 25, 5);
    expect(segs).toEqual([
      { kind: 'work', minutes: 25 }, { kind: 'break', minutes: 5 },
      { kind: 'work', minutes: 25 }, { kind: 'break', minutes: 5 },
    ]);
    expect(buildSegments(50, 25, 5).map((s) => s.minutes)).toEqual([25, 5, 20]);
    expect(summarize(buildSegments(50, 25, 5))).toEqual({ workBlocks: 2, workMinutes: 45, breakMinutes: 5 });
  });
  it('returns nothing for invalid plans', () => {
    expect(buildSegments(0, 25, 5)).toEqual([]);
    expect(buildSegments(60, 0, 5)).toEqual([]);
  });
  it('total always equals the sum of segments', () => {
    for (const [t, w, b] of [[100, 17, 4], [7, 25, 5], [90, 30, 10]] as const) {
      expect(buildSegments(t, w, b).reduce((a, s) => a + s.minutes, 0)).toBe(t);
    }
  });
  it('finds the phase from active seconds', () => {
    const plan = { totalMin: 60, workMin: 25, breakMin: 5 };
    expect(phaseAt(0, plan)).toMatchObject({ phase: 'work', index: 1, remainingSeconds: 1500 });
    expect(phaseAt(1500, plan)).toMatchObject({ phase: 'break', remainingSeconds: 300 });
    expect(phaseAt(1810, plan)).toMatchObject({ phase: 'work', index: 2, remainingSeconds: 1490 });
    expect(phaseAt(3600, plan).finished).toBe(true);
  });
});

const base: ActiveTimer = {
  client: 'A', project: 'P', task: 'T', billable: true, hourlyRate: 10,
  startedAt: '2026-12-11T09:00:00.000Z', status: 'running', intendedMin: 60,
  pomodoro: null, pauses: [], serverNow: '2026-12-11T09:10:00.000Z', activeSeconds: 600,
  phase: null, phaseIndex: 0, phaseRemainingSeconds: null, remainingSeconds: 3000, finished: false,
};

describe('local countdown', () => {
  it('counts down from the snapshot while running', () => {
    const d = computeDisplay(base, 1000, 6000);
    expect(d.activeSeconds).toBe(605);
    expect(d.remainingSeconds).toBe(2995);
    expect(phaseLabel(d, true)).toBe('Focus');
  });
  it('freezes while paused', () => {
    const d = computeDisplay({ ...base, status: 'paused' }, 1000, 999999);
    expect(d.activeSeconds).toBe(600);
  });
  it('flags finished when the intended time is reached', () => {
    const d = computeDisplay({ ...base, activeSeconds: 3599 }, 0, 2000);
    expect(d.finished).toBe(true);
    expect(d.remainingSeconds).toBe(0);
    expect(phaseLabel(d, true)).toBe('Finished');
  });
  it('rolls into the break phase locally', () => {
    const t: ActiveTimer = { ...base, pomodoro: { totalMin: 60, workMin: 25, breakMin: 5 }, activeSeconds: 1498 };
    const d = computeDisplay(t, 0, 3000);
    expect(d.phase).toBe('break');
    expect(phaseLabel(d, true)).toBe('Break');
    expect(ringValues(d, 60).seconds).toBeCloseTo(299, 5);
  });
  it('open-ended timers count up', () => {
    const d = computeDisplay({ ...base, intendedMin: null, remainingSeconds: null }, 0, 0);
    expect(ringValues(d, null).seconds).toBe(600);
    expect(phaseLabel(d, false)).toBe('Elapsed');
  });
});

describe('entry form math', () => {
  it('derives duration and amount', () => {
    expect(durationMinutes('2026-12-11', '09:00', '10:30')).toBe(90);
    expect(durationMinutes('2026-12-11', '', '10:30')).toBeNull();
    expect(billableAmount(90, '80', true)).toBe(120);
    expect(billableAmount(90, '80', false)).toBeNull();
    expect(billableAmount(90, '', true)).toBeNull();
  });
  it('converts local inputs to ISO', () => {
    expect(toIso('2026-12-11', '09:00')).toBe(new Date('2026-12-11T09:00').toISOString());
    expect(toIso('', '09:00')).toBeNull();
  });
  it('validates', () => {
    const ok = { client: 'a', project: 'b', task: 'c', billable: true, rate: '50', date: '2026-12-11', start: '09:00', end: '10:00' };
    expect(validateEntry(ok)).toEqual({});
    expect(validateEntry({ ...ok, end: '09:00' }).time).toMatch(/after start/);
    expect(validateEntry({ ...ok, rate: '' }).rate).toMatch(/rate/);
    expect(validateEntry({ ...ok, billable: false, rate: '' })).toEqual({});
    expect(validateEntry({ ...ok, rate: '-1' }).rate).toBeDefined();
    expect(Object.keys(validateEntry({ ...ok, client: ' ', task: '' })).sort()).toEqual(['client', 'task']);
  });
});

describe('filters', () => {
  const acme = LOOKUPS.clients[0]!;
  it('derives client checkbox state', () => {
    expect(clientState(acme, new Set())).toBe('all');
    expect(clientState(acme, new Set(['1:1']))).toBe('some');
    expect(clientState(acme, new Set(['1:1', '1:2']))).toBe('none');
  });
  it('toggles clients and projects', () => {
    const off = toggleClient(acme, new Set(), false);
    expect([...off].sort()).toEqual(['1:1', '1:2']);
    expect(toggleProject('1:1', off, true).has('1:1')).toBe(false);
    expect(toggleClient(acme, off, true).size).toBe(0);
  });
  it('builds the projects param only when something is unchecked', () => {
    expect(projectsParam(LOOKUPS, new Set())).toBeUndefined();
    expect(projectsParam(LOOKUPS, new Set(['1:2']))).toEqual(['1:1', '2:3']);
    expect(projectsParam(LOOKUPS, clearAll(LOOKUPS))).toEqual([]);
  });
});

describe('lookup narrowing', () => {
  it('narrows projects and tasks and ignores case', () => {
    expect(projectNames(LOOKUPS, 'acme')).toEqual(['Website', 'App']);
    expect(projectNames(LOOKUPS, 'Nobody')).toEqual([]);
    expect(taskNames(LOOKUPS, 'Acme', 'Website')).toEqual(['Design', 'Development']);
    expect(taskNames(LOOKUPS, 'Globex', 'Website')).toEqual([]);
    expect(findTask(LOOKUPS, 'Acme', 'Website', 'design')?.hourlyRate).toBe(80);
  });
});

describe('api helpers', () => {
  it('builds the report query string with repeated projects', () => {
    const qs = new URLSearchParams(reportQueryString({ period: 'week', date: '2026-12-11', tz: 'UTC', projects: ['1:1', '2:3'], status: 'unbilled', includeTasks: true }));
    expect(qs.getAll('projects')).toEqual(['1:1', '2:3']);
    expect(qs.get('status')).toBe('unbilled');
    expect(qs.get('includeTasks')).toBe('true');
  });
});

export type _Unused = LookupsResponse;
