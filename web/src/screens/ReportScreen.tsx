import { useCallback, useEffect, useRef, useState } from 'react';
import type { Invoice, InvoicePreview, InvoiceRequest, ReportClient, ReportPeriod, ReportResponse, StatusFilter } from '@timebill/shared';
import { api, errorMessage } from '../api';
import { useApp } from '../AppContext';
import { Banner, Loading } from '../components/Banner';
import { Dialog } from '../components/Dialog';
import { FiltersPanel } from '../components/FiltersPanel';
import { FilterIcon, NextIcon, PrevIcon, PrintIcon } from '../components/Icons';
import { Segmented } from '../components/Segmented';
import { projectsParam, selectedKeys, allKeys } from '../lib/filters';
import { formatHours, formatMoney, toDateInput } from '../lib/format';
import { localTimeZone, shiftAnchor } from '../lib/period';

const TZ = localTimeZone();

export function ReportScreen() {
  const { lookups, currencySymbol } = useApp();
  const [period, setPeriod] = useState<ReportPeriod>('week');
  const [date, setDate] = useState(() => toDateInput(new Date()));
  const [status, setStatus] = useState<StatusFilter>('all');
  const [includeTasks, setIncludeTasks] = useState(false);
  const [deselected, setDeselected] = useState<ReadonlySet<string>>(new Set());
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [preview, setPreview] = useState<{ client: ReportClient; data: InvoicePreview } | null>(null);
  const [invoiceBusy, setInvoiceBusy] = useState<number | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<Invoice | null>(null);

  const projects = projectsParam(lookups, deselected);
  const projectsKey = projects ? projects.join(',') : '*';
  const noneSelected = allKeys(lookups).length > 0 && selectedKeys(lookups, deselected).length === 0;
  const seq = useRef(0);

  useEffect(() => {
    if (noneSelected) { setReport(null); setLoading(false); setError(null); return; }
    const mine = ++seq.current;
    setLoading(true);
    api.getReport({ period, date, tz: TZ, status, includeTasks, projects })
      .then((r) => { if (mine === seq.current) { setReport(r); setError(null); } })
      .catch((e) => { if (mine === seq.current) setError(errorMessage(e)); })
      .finally(() => { if (mine === seq.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, date, status, includeTasks, projectsKey, noneSelected, reloadTick]);

  const invoiceRequest = useCallback((client: ReportClient): InvoiceRequest => ({
    clientId: client.clientId, period, date, tz: TZ, ...(projects ? { projects } : {}),
  }), [period, date, projects]);

  const openPreview = async (client: ReportClient) => {
    setInvoiceBusy(client.clientId);
    setError(null);
    setCreated(null);
    try {
      const data = await api.previewInvoice(invoiceRequest(client));
      setDialogError(null);
      setPreview({ client, data });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setInvoiceBusy(null);
    }
  };

  const confirmInvoice = async () => {
    if (!preview || creating) return;
    setCreating(true);
    setDialogError(null);
    try {
      const inv = await api.createInvoice(invoiceRequest(preview.client));
      setPreview(null);
      setCreated(inv);
      setReloadTick((n) => n + 1);
    } catch (e) {
      setDialogError(errorMessage(e));
    } finally {
      setCreating(false);
    }
  };

  const filterSummary = (() => {
    const total = allKeys(lookups).length;
    const sel = selectedKeys(lookups, deselected).length;
    return total === 0 || sel === total ? 'all projects' : `${sel} of ${total} projects`;
  })();

  const totals = report?.totals;
  const hasData = report && report.clients.length > 0;

  return (
    <section aria-labelledby="report-h" className="report">
      <div className="report-top no-print">
        <h1 id="report-h" className="screen-title">Report</h1>
        <a className="btn btn-small" href="#/invoices">Invoices</a>
      </div>
      <h1 className="print-only">TimeBill report: {report?.label}</h1>

      <div className="report-layout">
        <div className="report-main">
          <div className="report-controls no-print">
            <Segmented
              label="Report period"
              value={period}
              onChange={(p) => { setPeriod(p); }}
              options={[{ value: 'week', label: 'Weekly' }, { value: 'month', label: 'Monthly' }]}
            />
            <div className="period-nav">
              <button type="button" className="btn btn-icon" aria-label="Previous period" onClick={() => setDate(shiftAnchor(period, date, -1))}><PrevIcon /></button>
              <span className="period-label" aria-live="polite">{report?.label ?? ' '}</span>
              <button type="button" className="btn btn-icon" aria-label="Next period" onClick={() => setDate(shiftAnchor(period, date, 1))}><NextIcon /></button>
            </div>
            <div className="report-buttons">
              <button type="button" className="btn btn-small filters-open" onClick={() => setFiltersOpen(true)}><FilterIcon /> Filters</button>
              <button type="button" className="btn btn-small" onClick={() => window.print()}><PrintIcon /> Print</button>
            </div>
          </div>
          <p className="print-only">Status: {status}. Showing {filterSummary}.</p>

          {error && <Banner kind="error" onRetry={() => setReloadTick((n) => n + 1)}>{error}</Banner>}
          {created && (
            <Banner kind="success">
              {`Invoice ${created.number} created. `}
              <a href={`#/invoices/${created.id}`}>View invoice</a>
            </Banner>
          )}

          {noneSelected && <p className="empty card">No projects selected. Tick a client or project in the filters.</p>}
          {!noneSelected && loading && !report && <Loading label="Loading report" />}

          {totals && !noneSelected && (
            <div className={loading ? 'cards dim' : 'cards'} aria-label="Summary">
              <div className="stat"><span className="stat-label">Hours</span><span className="stat-value">{formatHours(totals.minutes)}</span></div>
              <div className="stat"><span className="stat-label">Revenue</span><span className="stat-value">{formatMoney(totals.revenue, currencySymbol)}</span></div>
              <div className="stat"><span className="stat-label">Billed</span><span className="stat-value">{formatMoney(totals.billed, currencySymbol)}</span></div>
              <div className="stat"><span className="stat-label">Unbilled</span><span className="stat-value">{formatMoney(totals.unbilled, currencySymbol)}</span></div>
            </div>
          )}

          {report && !noneSelected && !hasData && !loading && <p className="empty card">No time tracked in this period for these filters.</p>}

          {hasData && !noneSelected && (
            <div className={loading ? 'groups dim' : 'groups'}>
              {report.clients.map((c) => (
                <article key={c.clientId} className="card group" aria-label={`Client ${c.name}`}>
                  <header className="group-head">
                    <div>
                      <h2>{c.name}</h2>
                      <p className="muted small">{`Billed ${formatMoney(c.billed, currencySymbol)} · Unbilled ${formatMoney(c.unbilled, currencySymbol)}`}</p>
                    </div>
                    <div className="group-nums">
                      <span>{formatHours(c.minutes)}</span>
                      <strong>{formatMoney(c.revenue, currencySymbol)}</strong>
                    </div>
                    {c.unbilled > 0 ? (
                      <button type="button" className="btn btn-small btn-primary no-print" disabled={invoiceBusy !== null} onClick={() => void openPreview(c)} aria-label={`Generate invoice for ${c.name}`}>
                        Generate invoice
                      </button>
                    ) : (
                      <span className="badge">{c.revenue > 0 ? 'All billed' : 'Nothing to bill'}</span>
                    )}
                  </header>
                  <ul className="rows">
                    {c.projects.map((p) => (
                      <li key={p.projectId}>
                        <div className="row-line">
                          <span>{p.name}</span>
                          <span>{formatHours(p.minutes)}</span>
                          <span>{formatMoney(p.revenue, currencySymbol)}</span>
                        </div>
                        {p.tasks && (
                          <ul className="rows task-rows">
                            {p.tasks.map((t) => (
                              <li key={t.taskId} className="row-line">
                                <span>{t.name}{!t.billable && <em className="muted"> non-billable</em>}</span>
                                <span>{formatHours(t.minutes)}</span>
                                <span>{formatMoney(t.revenue, currencySymbol)}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          )}
        </div>

        <FiltersPanel
          lookups={lookups}
          deselected={deselected}
          onDeselected={setDeselected}
          status={status}
          onStatus={setStatus}
          includeTasks={includeTasks}
          onIncludeTasks={setIncludeTasks}
          open={filtersOpen}
          onClose={() => setFiltersOpen(false)}
        />
      </div>

      {preview && (
        <Dialog
          title={`Invoice preview for ${preview.data.client}`}
          onClose={() => !creating && setPreview(null)}
          actions={
            <>
              <button type="button" className="btn" disabled={creating} onClick={() => setPreview(null)}>Cancel</button>
              <button type="button" className="btn btn-primary" disabled={creating} onClick={() => void confirmInvoice()}>Create invoice</button>
            </>
          }
        >
          <p className="muted small">
            Period {preview.data.periodStart} to {preview.data.periodEnd}. Filters: {filterSummary}. Only unbilled entries in this period are invoiced.
          </p>
          <table className="lines">
            <thead><tr><th>Entry</th><th>Time</th><th>Rate</th><th>Amount</th></tr></thead>
            <tbody>
              {preview.data.lines.map((l) => (
                <tr key={l.entryId}>
                  <td>{l.project} / {l.task}</td>
                  <td>{formatHours(l.minutes)}</td>
                  <td>{formatMoney(l.rate, currencySymbol)}</td>
                  <td>{formatMoney(l.amount, currencySymbol)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><th colSpan={3}>Total</th><th>{formatMoney(preview.data.total, currencySymbol)}</th></tr></tfoot>
          </table>
          {dialogError && <Banner kind="error">{dialogError}</Banner>}
        </Dialog>
      )}
    </section>
  );
}
