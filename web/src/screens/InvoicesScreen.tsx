import { useEffect, useState } from 'react';
import type { Invoice, InvoicesResponse } from '@timebill/shared';
import { api, errorMessage } from '../api';
import { useApp } from '../AppContext';
import { Banner, Loading } from '../components/Banner';
import { PrintIcon } from '../components/Icons';
import { formatHours, formatMoney } from '../lib/format';

export function InvoicesScreen() {
  const { currencySymbol } = useApp();
  const [data, setData] = useState<InvoicesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.listInvoices().then(setData, (e) => { setError(errorMessage(e)); setData({ invoices: [] }); });
  }, []);
  return (
    <section aria-labelledby="inv-h">
      <div className="report-top">
        <h1 id="inv-h" className="screen-title">Invoices</h1>
        <a className="btn btn-small" href="#/report">Back to report</a>
      </div>
      {error && <Banner kind="error">{error}</Banner>}
      {!data && <Loading label="Loading invoices" />}
      {data && data.invoices.length === 0 && !error && <p className="empty card">No invoices yet. Generate one from the report.</p>}
      <ul className="entry-list">
        {data?.invoices.map((i) => (
          <li key={i.id} className="card entry">
            <div className="entry-main">
              <strong>{i.number}</strong>
              <span>{i.client}</span>
              <span className="muted small">{i.periodStart} to {i.periodEnd}</span>
            </div>
            <div className="entry-side">
              <strong>{formatMoney(i.total, currencySymbol)}</strong>
              <a href={`#/invoices/${i.id}`} className="btn btn-small" aria-label={`View ${i.number}`}>View</a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function InvoiceDetailScreen({ id }: { id: number }) {
  const { currencySymbol } = useApp();
  const [inv, setInv] = useState<Invoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setInv(null);
    api.getInvoice(id).then(setInv, (e) => setError(errorMessage(e)));
  }, [id]);
  return (
    <section aria-labelledby="invd-h" className="invoice">
      <div className="report-top no-print">
        <a className="btn btn-small" href="#/invoices">All invoices</a>
        <button type="button" className="btn btn-small" onClick={() => window.print()}><PrintIcon /> Print</button>
      </div>
      {error && <Banner kind="error">{error}</Banner>}
      {!inv && !error && <Loading label="Loading invoice" />}
      {inv && (
        <div className="card invoice-sheet">
          <h1 id="invd-h">Invoice {inv.number}</h1>
          <p><strong>{inv.client}</strong></p>
          <p className="muted">Period {inv.periodStart} to {inv.periodEnd}. Created {new Date(inv.createdAt).toLocaleDateString()}.</p>
          <table className="lines">
            <thead><tr><th>Date</th><th>Project / task</th><th>Time</th><th>Rate</th><th>Amount</th></tr></thead>
            <tbody>
              {inv.lines.map((l) => (
                <tr key={l.entryId}>
                  <td>{new Date(l.startAt).toLocaleDateString()}</td>
                  <td>{l.project} / {l.task}</td>
                  <td>{formatHours(l.minutes)}</td>
                  <td>{formatMoney(l.rate, currencySymbol)}</td>
                  <td>{formatMoney(l.amount, currencySymbol)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><th colSpan={4}>Total</th><th>{formatMoney(inv.total, currencySymbol)}</th></tr></tfoot>
          </table>
        </div>
      )}
    </section>
  );
}
