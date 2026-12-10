import { useEffect, useState } from 'react';
import { api } from './api';
import { AppProvider } from './AppContext';
import { EntriesScreen } from './screens/EntriesScreen';
import { InvoiceDetailScreen, InvoicesScreen } from './screens/InvoicesScreen';
import { ManualScreen } from './screens/ManualScreen';
import { ReportScreen } from './screens/ReportScreen';
import { TimerScreen } from './screens/TimerScreen';

export type Route = { name: 'timer' | 'manual' | 'entries' | 'report' | 'invoices' } | { name: 'invoice'; id: number };

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [a, b] = parts;
  if (a === 'manual' || a === 'entries' || a === 'report') return { name: a };
  if (a === 'invoices') {
    const id = Number(b);
    return b && Number.isInteger(id) ? { name: 'invoice', id } : { name: 'invoices' };
  }
  return { name: 'timer' };
}

const NAV: { name: Route['name']; href: string; label: string }[] = [
  { name: 'timer', href: '#/timer', label: 'Timer' },
  { name: 'manual', href: '#/manual', label: 'Manual entry' },
  { name: 'entries', href: '#/entries', label: 'Entries' },
  { name: 'report', href: '#/report', label: 'Report' },
];

export function App() {
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parseRoute(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const section = route.name === 'invoices' || route.name === 'invoice' ? 'report' : route.name;

  return (
    <AppProvider>
      <header className="app-header no-print">
        <span className="brand">TimeBill</span>
        <nav className="segmented nav" aria-label="Main">
          {NAV.map((n) => (
            <a key={n.name} href={n.href} className={section === n.name ? 'seg on' : 'seg'} aria-current={section === n.name ? 'page' : undefined}>
              {n.label}
            </a>
          ))}
        </nav>
      </header>
      <main className="app-main">
        {route.name === 'timer' && <TimerScreen />}
        {route.name === 'manual' && <ManualScreen />}
        {route.name === 'entries' && <EntriesScreen />}
        {route.name === 'report' && <ReportScreen />}
        {route.name === 'invoices' && <InvoicesScreen />}
        {route.name === 'invoice' && <InvoiceDetailScreen id={route.id} />}
      </main>
      <footer className="app-footer no-print">
        <a className="btn btn-small" href={api.exportDbUrl} download>Download backup</a>
        <p className="muted small">Saves a copy of your whole TimeBill database (SQLite file). Keep it somewhere safe.</p>
      </footer>
    </AppProvider>
  );
}
