import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActiveTimer } from '@timebill/shared';
import { AppProvider } from '../AppContext';
import { installFetch } from '../test/fetchMock';
import { TimerScreen } from './TimerScreen';

const T0 = new Date('2026-12-11T09:41:00').getTime();

function timer(over: Partial<ActiveTimer> = {}): ActiveTimer {
  return {
    client: 'Acme', project: 'Website', task: 'Design', billable: true, hourlyRate: 80,
    startedAt: new Date(T0).toISOString(), status: 'running', intendedMin: 60, pomodoro: { totalMin: 60, workMin: 25, breakMin: 5 },
    pauses: [], serverNow: new Date(T0).toISOString(), activeSeconds: 0, phase: 'work', phaseIndex: 1,
    phaseRemainingSeconds: 1500, remainingSeconds: 3600, finished: false, ...over,
  };
}

const ui = () => render(<AppProvider><TimerScreen /></AppProvider>);
const flush = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(0); }); };

beforeEach(() => { vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'], now: T0 }); });
afterEach(() => { vi.useRealTimers(); });

describe('TimerScreen', () => {
  it('restores a running timer on load and ticks locally', async () => {
    installFetch({ 'GET /api/timer': { timer: timer({ activeSeconds: 100, phaseRemainingSeconds: 1400 }) } });
    ui();
    await flush();
    expect(screen.getByRole('button', { name: 'Pause timer' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stop and save' })).toBeInTheDocument();
    expect(screen.getByText('Work 1')).toBeInTheDocument();
    expect(screen.getByText('23:20')).toBeInTheDocument();
    expect(screen.getByText(/Started 09:41\. Stop time is recorded on pause\./)).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(screen.getByText('23:17')).toBeInTheDocument();
  });

  it('shows the idle form with the pomodoro preview math', async () => {
    installFetch({ 'GET /api/timer': { timer: null } });
    ui();
    await flush();
    expect(screen.getByRole('button', { name: 'Start timer' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Pomodoro' }));
    expect(screen.getByRole('img', { name: /2 work blocks, 50 minutes of work and 10 minutes of breaks/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Work plus 5' }));
    fireEvent.click(screen.getByRole('button', { name: 'Total time minus 15' }));
    // total 45, work 30, break 5 -> 30 + 5 + 10
    expect(screen.getByRole('img', { name: /2 work blocks, 40 minutes of work and 5 minutes of breaks/ })).toBeInTheDocument();
    expect(screen.getByText('30:00')).toBeInTheDocument();
  });

  it('validates before starting', async () => {
    const calls = installFetch({ 'GET /api/timer': { timer: null } });
    ui();
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Start timer' }));
    expect(screen.getByText('Enter a client.')).toBeInTheDocument();
    expect(screen.getByText('Enter an hourly rate for a billable task.')).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/api/timer/start')).toBe(false);
  });

  it('starts a timer with the typed values and pomodoro plan', async () => {
    const calls = installFetch({
      'GET /api/timer': { timer: null },
      'POST /api/timer/start': () => ({ timer: timer() }),
    });
    ui();
    await flush();
    const type = (name: string, value: string) => fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } });
    type('Client', 'Acme'); type('Project', 'Website'); type('Task', 'Design');
    fireEvent.click(screen.getByRole('switch', { name: 'Pomodoro' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start timer' }));
    await flush();
    const start = calls.find((c) => c.path === '/api/timer/start')!;
    expect(start.body).toMatchObject({
      client: 'Acme', project: 'Website', task: 'Design', billable: true, hourlyRate: 80,
      intendedMin: 60, pomodoro: { totalMin: 60, workMin: 25, breakMin: 5 },
    });
    expect(screen.getByRole('button', { name: 'Pause timer' })).toBeInTheDocument();
  });

  it('pauses, then resumes', async () => {
    installFetch({
      'GET /api/timer': { timer: timer() },
      'POST /api/timer/pause': () => ({ timer: timer({ status: 'paused', activeSeconds: 10, pauses: [{ startAt: new Date(T0).toISOString(), endAt: null }] }) }),
      'POST /api/timer/resume': () => ({ timer: timer({ activeSeconds: 10 }) }),
    });
    ui();
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Pause timer' }));
    await flush();
    expect(screen.getByRole('button', { name: 'Resume timer' })).toBeInTheDocument();
    expect(screen.getByText(/Paused at 09:41/)).toBeInTheDocument();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByText('24:50')).toBeInTheDocument(); // frozen while paused
    fireEvent.click(screen.getByRole('button', { name: 'Resume timer' }));
    await flush();
    expect(screen.getByRole('button', { name: 'Pause timer' })).toBeInTheDocument();
  });

  it('shows a finished state when the intended duration is reached', async () => {
    installFetch({ 'GET /api/timer': { timer: timer({ pomodoro: null, intendedMin: 25, activeSeconds: 1500, finished: true, remainingSeconds: 0, phase: null, phaseRemainingSeconds: null }) } });
    ui();
    await flush();
    expect(screen.getAllByText('Finished').length).toBeGreaterThan(0);
    expect(screen.getByText(/Time is up/)).toBeInTheDocument();
  });

  it('stops and saves, then shows the saved entry', async () => {
    const calls = installFetch({
      'GET /api/timer': { timer: timer() },
      'POST /api/timer/stop': { entry: { id: 1, client: 'Acme', project: 'Website', task: 'Design', minutes: 25 } },
    });
    ui();
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Stop and save' }));
    await flush();
    expect(calls.some((c) => c.path === '/api/timer/stop')).toBe(true);
    expect(screen.getByText('Saved 25m to Acme / Website / Design.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start timer' })).toBeInTheDocument();
  });

  it('re-syncs with the server about every 15 seconds', async () => {
    const calls = installFetch({ 'GET /api/timer': { timer: timer() } });
    ui();
    await flush();
    const n = () => calls.filter((c) => c.path === '/api/timer').length;
    expect(n()).toBe(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
    await waitFor(() => expect(n()).toBe(2));
  });
});
