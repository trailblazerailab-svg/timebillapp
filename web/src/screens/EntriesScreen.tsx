import { useCallback, useEffect, useRef, useState } from 'react';
import type { Entry } from '@timebill/shared';
import { api, errorMessage } from '../api';
import { useApp } from '../AppContext';
import { Banner, Loading } from '../components/Banner';
import { Dialog } from '../components/Dialog';
import { EntryForm } from '../components/EntryForm';
import { DEFAULT_ENTRY_RANGE, ENTRY_RANGES, emptyRangeText, rangeFrom, type EntryRange } from '../lib/entryRange';
import { formatDateShort, formatHours, formatMoney, isoToDateInput, isoToTimeInput } from '../lib/format';

const PAGE_SIZE = 100;

export function EntriesScreen() {
  const { currencySymbol, refreshLookups } = useApp();
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Entry | null>(null);
  const [deleting, setDeleting] = useState<Entry | null>(null);
  const [busy, setBusy] = useState(false);
  const [range, setRange] = useState<EntryRange>(DEFAULT_ENTRY_RANGE);
  const [visible, setVisible] = useState(PAGE_SIZE);

  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const r = await api.listEntries({ from: rangeFrom(range) });
      if (mine !== seq.current) return;
      setEntries([...r.entries].sort((a, b) => b.startAt.localeCompare(a.startAt)));
      setError(null);
    } catch (e) {
      if (mine !== seq.current) return;
      setError(errorMessage(e));
      setEntries((prev) => prev ?? []);
    }
  }, [range]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setVisible(PAGE_SIZE); }, [range]);

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.deleteEntry(deleting.id);
      setDeleting(null);
      await load();
      await refreshLookups();
    } catch (e) {
      setError(errorMessage(e));
      setDeleting(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="entries-h">
      <div className="report-top">
        <h1 id="entries-h" className="screen-title">Entries</h1>
        <div className="field range-field">
          <label htmlFor="entries-range">Show</label>
          <select id="entries-range" value={range} onChange={(e) => { setEntries(null); setRange(e.target.value as EntryRange); }}>
            {ENTRY_RANGES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </div>
      </div>
      {error && <Banner kind="error" onRetry={() => void load()}>{error}</Banner>}
      {entries === null && <Loading label="Loading entries" />}
      {entries?.length === 0 && !error && <p className="empty card">{emptyRangeText(range)} Start the timer or add one manually.</p>}
      <ul className="entry-list">
        {entries?.slice(0, visible).map((en) => {
          const billed = en.status === 'billed';
          return (
            <li key={en.id} className="card entry">
              <div className="entry-main">
                <strong>{en.client} / {en.project}</strong>
                <span>{en.task}</span>
                <span className="muted small">
                  {formatDateShort(en.startAt)}, {isoToTimeInput(en.startAt)} to {isoToTimeInput(en.endAt)}
                </span>
              </div>
              <div className="entry-side">
                <span>{formatHours(en.minutes)}</span>
                <span>{en.billable ? formatMoney(en.amount, currencySymbol) : 'Non-billable'}</span>
                {billed && <span className="badge">Billed</span>}
              </div>
              {!billed && (
                <div className="entry-actions">
                  <button type="button" className="btn btn-small" onClick={() => setEditing(en)} aria-label={`Edit ${en.task} entry`}>Edit</button>
                  <button type="button" className="btn btn-small btn-danger" onClick={() => setDeleting(en)} aria-label={`Delete ${en.task} entry`}>Delete</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {entries && entries.length > 0 && (
        <div className="list-foot">
          <p className="muted small" aria-live="polite">Showing {Math.min(visible, entries.length)} of {entries.length} entries</p>
          {entries.length > visible && (
            <button type="button" className="btn" onClick={() => setVisible((n) => n + PAGE_SIZE)}>Load more</button>
          )}
        </div>
      )}

      {editing && (
        <Dialog title="Edit entry" onClose={() => setEditing(null)} actions={null}>
          <EntryForm
            submitLabel="Save changes"
            savedMessage="Changes saved."
            initial={{
              client: editing.client, project: editing.project, task: editing.task, billable: editing.billable,
              rate: editing.hourlyRate == null ? '' : String(editing.hourlyRate),
              date: isoToDateInput(editing.startAt), start: isoToTimeInput(editing.startAt), end: isoToTimeInput(editing.endAt),
            }}
            onCancel={() => setEditing(null)}
            onSubmit={async (req) => {
              await api.updateEntry(editing.id, req);
              setEditing(null);
              await load();
              await refreshLookups();
            }}
          />
        </Dialog>
      )}
      {deleting && (
        <Dialog
          title="Delete entry"
          onClose={() => setDeleting(null)}
          actions={
            <>
              <button type="button" className="btn" onClick={() => setDeleting(null)}>Cancel</button>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void confirmDelete()}>Delete entry</button>
            </>
          }
        >
          <p>Delete {deleting.client} / {deleting.project} / {deleting.task} ({formatHours(deleting.minutes)})? This cannot be undone.</p>
        </Dialog>
      )}
    </section>
  );
}
