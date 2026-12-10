import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import type { LookupsResponse } from '@timebill/shared';
import { AppProvider } from '../AppContext';

export interface Call { method: string; path: string; query: URLSearchParams; body: any }
export class Reply { constructor(public status: number, public body: unknown) {} }
export const reply = (status: number, body: unknown) => new Reply(status, body);
export const apiError = (status: number, code: string, message: string) => new Reply(status, { error: { code, message } });
type Handler = ((c: Call) => unknown) | unknown;

export const LOOKUPS: LookupsResponse = {
  clients: [
    { id: 1, name: 'Acme', projects: [
      { id: 1, name: 'Website', tasks: [
        { id: 1, name: 'Design', billable: true, hourlyRate: 80 },
        { id: 2, name: 'Development', billable: true, hourlyRate: 90 },
      ] },
      { id: 2, name: 'App', tasks: [{ id: 3, name: 'Research', billable: false, hourlyRate: null }] },
    ] },
    { id: 2, name: 'Globex', projects: [{ id: 3, name: 'Branding', tasks: [{ id: 4, name: 'Logo', billable: true, hourlyRate: 60 }] }] },
  ],
};

/** Replace global fetch with a router. Keys look like "GET /api/lookups". Returns the recorded calls. */
export function installFetch(routes: Record<string, Handler>): Call[] {
  const calls: Call[] = [];
  const all: Record<string, Handler> = { 'GET /api/config': { currency: 'USD', currencySymbol: '$', weekStart: 'monday' }, 'GET /api/lookups': LOOKUPS, ...routes };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    const method = init?.method ?? 'GET';
    const call: Call = { method, path: url.pathname, query: url.searchParams, body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    const h = all[`${method} ${url.pathname}`];
    if (h === undefined) return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: `No mock for ${method} ${url.pathname}` } }), { status: 404 });
    const out = typeof h === 'function' ? (h as (c: Call) => unknown)(call) : h;
    if (out instanceof Reply) return new Response(out.status === 204 ? null : JSON.stringify(out.body), { status: out.status });
    if (out === undefined) return new Response(null, { status: 204 });
    return new Response(JSON.stringify(out), { status: 200 });
  }) as typeof fetch;
  return calls;
}

export function renderApp(ui: ReactElement) {
  return render(<AppProvider>{ui}</AppProvider>);
}
