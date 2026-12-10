import { useCallback, useEffect, useRef, useState } from 'react';
import type { ActiveTimer, Entry, StartTimerRequest, TimerResponse } from '@timebill/shared';
import { api, errorMessage } from '../api';
import { useApp } from '../AppContext';
import { Banner, Loading } from '../components/Banner';
import { Dialog } from '../components/Dialog';
import { EntryFields, useEntryFields } from '../components/EntryFields';
import { ProgressRing } from '../components/ProgressRing';
import { SegmentBar } from '../components/SegmentBar';
import { Stepper } from '../components/Stepper';
import { Toggle } from '../components/Toggle';
import { computeDisplay, phaseLabel, ringValues } from '../lib/countdown';
import { parseRate, validateNames, type EntryErrors } from '../lib/entryForm';
import { formatHours, formatMoney, isoToTimeInput } from '../lib/format';

const POLL_MS = 15000;

interface Snapshot { timer: ActiveTimer | null; at: number }

function statusLine(t: ActiveTimer | null): string {
  if (!t) return 'Press Start timer to record the start time.';
  const started = isoToTimeInput(t.startedAt);
  if (t.status === 'paused') {
    const last = [...t.pauses].reverse().find((p) => p.endAt === null);
    return `Started ${started}. Paused${last ? ` at ${isoToTimeInput(last.startAt)}` : ''}. Resume to keep counting.`;
  }
  return `Started ${started}. Stop time is recorded on pause.`;
}

export function TimerScreen() {
  const { lookups, currencySymbol, refreshLookups } = useApp();
  const f = useEntryFields(lookups);
  const [errors, setErrors] = useState<EntryErrors>({});
  const [pomoOn, setPomoOn] = useState(false);
  const [total, setTotal] = useState(60);
  const [work, setWork] = useState(25);
  const [brk, setBrk] = useState(5);
  const [planError, setPlanError] = useState<string | null>(null);

  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<Entry | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const mounted = useRef(true);

  const apply = useCallback((r: TimerResponse) => {
    if (mounted.current) setSnap({ timer: r.timer, at: Date.now() });
  }, []);

  const sync = useCallback(async () => {
    try {
      apply(await api.getTimer());
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
      setSnap((s) => s ?? { timer: null, at: Date.now() });
    }
  }, [apply]);

  // Restore on load, then re-sync every ~15 s.
  useEffect(() => {
    mounted.current = true;
    void sync();
    const id = setInterval(() => void sync(), POLL_MS);
    return () => { mounted.current = false; clearInterval(id); };
  }, [sync]);

  const timer = snap?.timer ?? null;
  const active = timer !== null;
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
      await sync();
    } finally {
      setBusy(false);
    }
  };

  const start = () => {
    setSaved(null);
    const errs = validateNames({ client: f.client, project: f.project, task: f.task, billable: f.billable, rate: f.rate });
    setErrors(errs);
    let planErr: string | null = null;
    if (pomoOn) {
      if (total <= 0) planErr = 'Set a total time for the Pomodoro plan.';
      else if (total < work) planErr = 'Total time must be at least one work period.';
    }
    setPlanError(planErr);
    if (Object.keys(errs).length > 0 || planErr) return;
    const req: StartTimerRequest = {
      client: f.client.trim(), project: f.project.trim(), task: f.task.trim(), billable: f.billable,
      hourlyRate: f.billable ? parseRate(f.rate) : null,
      intendedMin: total > 0 ? total : null,
      pomodoro: pomoOn ? { totalMin: total, workMin: work, breakMin: brk } : null,
    };
    void run(async () => { apply(await api.startTimer(req)); });
  };
  const pause = () => run(async () => { apply(await api.pauseTimer()); });
  const resume = () => run(async () => { apply(await api.resumeTimer()); });
  const stop = () => run(async () => {
    const r = await api.stopTimer();
    apply({ timer: null });
    setSaved(r.entry);
    await refreshLookups();
  });
  const discard = () => run(async () => {
    setConfirmDiscard(false);
    await api.discardTimer();
    apply({ timer: null });
  });

  if (snap === null) return <Loading label="Loading timer" />;

  // Ring content
  let ringSeconds: number;
  let ringProgress = 0;
  let ringLabel: string;
  let finished = false;
  if (timer) {
    const d = computeDisplay(timer, snap.at, now);
    const r = ringValues(d, timer.intendedMin);
    ringSeconds = r.seconds;
    ringProgress = r.progress;
    ringLabel = phaseLabel(d, timer.intendedMin != null);
    finished = d.finished;
    if (timer.status === 'paused' && !d.finished) ringLabel += ' (paused)';
  } else if (pomoOn) {
    ringSeconds = work * 60;
    ringLabel = 'Work 1';
  } else {
    ringSeconds = total * 60;
    ringLabel = total > 0 ? 'Ready' : 'No limit';
  }
  const plan = timer?.pomodoro ?? (pomoOn ? { totalMin: total, workMin: work, breakMin: brk } : null);

  return (
    <section aria-labelledby="timer-h">
      <h1 id="timer-h" className="screen-title">Timer</h1>
      {error && <Banner kind="error">{error}</Banner>}
      {saved && (
        <Banner kind="success">
          {`Saved ${formatHours(saved.minutes)} to ${saved.client} / ${saved.project} / ${saved.task}.`}
        </Banner>
      )}

      <div className="card form">
        {timer ? (
          <div className="timer-summary">
            <strong>{timer.client} / {timer.project}</strong>
            <span>{timer.task}</span>
            <span className="muted small">
              {timer.billable ? `Billable${timer.hourlyRate != null ? `, ${formatMoney(timer.hourlyRate, currencySymbol)} per hour` : ''}` : 'Non-billable'}
            </span>
          </div>
        ) : (
          <EntryFields f={f} lookups={lookups} symbol={currencySymbol} errors={errors} />
        )}
      </div>

      <div className="card ring-card">
        <ProgressRing seconds={ringSeconds} progress={ringProgress} label={ringLabel} finished={finished} />
        {finished && <p className="finished-note" role="status">Time is up. Stop and save when you are done.</p>}
        <p className="muted status-line">{statusLine(timer)}</p>
      </div>

      {!timer ? (
        <div className="card form">
          <Toggle label="Pomodoro" checked={pomoOn} onChange={setPomoOn} />
          <Stepper label="Total time" value={total} min={pomoOn ? 1 : 0} max={720} steps={[15, 5, 1]} zeroLabel="No limit" onChange={setTotal} />
          {pomoOn && (
            <>
              <Stepper label="Work" value={work} min={1} max={180} steps={[5, 1]} onChange={setWork} />
              <Stepper label="Break" value={brk} min={1} max={60} steps={[5, 1]} onChange={setBrk} />
              <SegmentBar totalMin={total} workMin={work} breakMin={brk} />
            </>
          )}
          {planError && <p className="field-error">{planError}</p>}
        </div>
      ) : (
        plan && (
          <div className="card form">
            <strong>Pomodoro plan</strong>
            <SegmentBar totalMin={plan.totalMin} workMin={plan.workMin} breakMin={plan.breakMin} />
          </div>
        )
      )}

      <div className="actions sticky-actions">
        {!timer && <button type="button" className="btn btn-primary" disabled={busy} onClick={start}>Start timer</button>}
        {timer?.status === 'running' && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void pause()}>Pause timer</button>}
        {timer?.status === 'paused' && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void resume()}>Resume timer</button>}
        {timer && <button type="button" className="btn" disabled={busy} onClick={() => void stop()}>Stop and save</button>}
        {timer && <button type="button" className="btn btn-link" disabled={busy} onClick={() => setConfirmDiscard(true)}>Discard</button>}
      </div>

      {confirmDiscard && (
        <Dialog
          title="Discard timer"
          onClose={() => setConfirmDiscard(false)}
          actions={
            <>
              <button type="button" className="btn" onClick={() => setConfirmDiscard(false)}>Keep timer</button>
              <button type="button" className="btn btn-danger" onClick={() => void discard()}>Discard timer</button>
            </>
          }
        >
          <p>Discard this timer without saving an entry?</p>
        </Dialog>
      )}
    </section>
  );
}
