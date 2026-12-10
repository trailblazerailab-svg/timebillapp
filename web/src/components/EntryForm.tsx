import { useState, type FormEvent } from 'react';
import type { CreateManualEntryRequest } from '@timebill/shared';
import { useApp } from '../AppContext';
import { ApiClientError, errorMessage } from '../api';
import { Banner } from './Banner';
import { EntryFields, useEntryFields } from './EntryFields';
import { billableAmount, durationMinutes, parseRate, toIso, validateEntry, type EntryErrors } from '../lib/entryForm';
import { formatHours, formatMoney, toDateInput } from '../lib/format';

export interface EntryFormInitial {
  client: string; project: string; task: string; billable: boolean; rate: string; date: string; start: string; end: string;
}

export function EntryForm({ initial, submitLabel, savedMessage = 'Entry saved.', resetOnSave, onSubmit, onCancel }: {
  initial?: EntryFormInitial;
  submitLabel: string;
  savedMessage?: string;
  resetOnSave?: boolean;
  onSubmit: (req: CreateManualEntryRequest) => Promise<void>;
  onCancel?: () => void;
}) {
  const { lookups, currencySymbol } = useApp();
  const f = useEntryFields(lookups, initial);
  const [date, setDate] = useState(initial?.date ?? toDateInput(new Date()));
  const [start, setStart] = useState(initial?.start ?? '');
  const [end, setEnd] = useState(initial?.end ?? '');
  const [errors, setErrors] = useState<EntryErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const minutes = durationMinutes(date, start, end);
  const amount = billableAmount(minutes, f.rate, f.billable);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    setServerError(null);
    setConflict(null);
    const values = { client: f.client, project: f.project, task: f.task, billable: f.billable, rate: f.rate, date, start, end };
    const errs = validateEntry(values);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    const startAt = toIso(date, start)!;
    const endAt = toIso(date, end)!;
    setBusy(true);
    try {
      await onSubmit({
        client: f.client.trim(), project: f.project.trim(), task: f.task.trim(), billable: f.billable,
        hourlyRate: f.billable ? parseRate(f.rate) : null, startAt, endAt,
      });
      setSaved(true);
      if (resetOnSave) { f.reset(); setStart(''); setEnd(''); }
    } catch (err) {
      // 409 CONFLICT = the times overlap another entry: show it next to the time fields, not as a generic error.
      if (err instanceof ApiClientError && err.code === 'CONFLICT') setConflict(err.message);
      else setServerError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card form" onSubmit={submit} noValidate>
      <EntryFields f={f} lookups={lookups} symbol={currencySymbol} errors={errors} />
      <div className="field">
        <label htmlFor="entry-date">Date</label>
        <input id="entry-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div className="row2">
        <div className="field">
          <label htmlFor="entry-start">Start</label>
          <input id="entry-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} aria-invalid={conflict ? true : undefined} aria-describedby={conflict ? "entry-conflict" : undefined} />
        </div>
        <div className="field">
          <label htmlFor="entry-end">End</label>
          <input id="entry-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} aria-invalid={conflict ? true : undefined} aria-describedby={conflict ? "entry-conflict" : undefined} />
        </div>
      </div>
      {errors.time && <p className="field-error">{errors.time}</p>}
      {conflict && <p className="field-error conflict" id="entry-conflict" role="alert">{`These times overlap another entry, so nothing was saved. ${conflict}`}</p>}
      <dl className="live">
        <div><dt>Duration</dt><dd data-testid="duration">{minutes != null && minutes > 0 ? formatHours(minutes) : '0m'}</dd></div>
        <div><dt>Billable amount</dt><dd data-testid="amount">{formatMoney(amount ?? 0, currencySymbol)}</dd></div>
      </dl>
      {serverError && <Banner kind="error">{serverError}</Banner>}
      {saved && <Banner kind="success">{savedMessage}</Banner>}
      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>{submitLabel}</button>
        {onCancel && <button type="button" className="btn" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
