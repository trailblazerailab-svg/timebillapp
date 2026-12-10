import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ReportResponse } from '@timebill/shared';
import { apiError, installFetch, renderApp } from '../test/fetchMock';
import { formatYmd, shiftAnchor } from '../lib/period';
import { ReportScreen } from './ReportScreen';

const REPORT: ReportResponse = {
  period: 'week', start: '2026-12-07', end: '2026-12-13', label: 'Mon 7 Dec to Sun 13 Dec 2026', currency: 'USD',
  totals: { minutes: 330, revenue: 400, billed: 100, unbilled: 300 },
  clients: [
    { clientId: 1, name: 'Acme', minutes: 270, revenue: 400, billed: 100, unbilled: 300, projects: [
      { projectId: 1, name: 'Website', minutes: 210, revenue: 400, billed: 100, unbilled: 300, tasks: [
        { taskId: 1, name: 'Design', billable: true, minutes: 150, revenue: 400, billed: 100, unbilled: 300 },
        { taskId: 3, name: 'Research', billable: false, minutes: 60, revenue: 0, billed: 0, unbilled: 0 },
      ] },
    ] },
    { clientId: 2, name: 'Globex', minutes: 60, revenue: 0, billed: 0, unbilled: 0, projects: [{ projectId: 3, name: 'Branding', minutes: 60, revenue: 60, billed: 60, unbilled: 0 }] },
  ],
};
// Globex is fully billed
REPORT.clients[1]!.revenue = 60; REPORT.clients[1]!.billed = 60;

describe('ReportScreen', () => {
  it('shows summary cards, grouped rows and per-client billing state', async () => {
    installFetch({ 'GET /api/reports': REPORT });
    renderApp(<ReportScreen />);
    expect(await screen.findByText('Mon 7 Dec to Sun 13 Dec 2026')).toBeInTheDocument();
    const cards = screen.getByLabelText('Summary');
    expect(within(cards).getByText('5h 30m')).toBeInTheDocument();
    expect(within(cards).getByText('$400.00')).toBeInTheDocument();
    expect(within(cards).getByText('$100.00')).toBeInTheDocument();
    expect(within(cards).getByText('$300.00')).toBeInTheDocument();
    const acme = screen.getByRole('article', { name: 'Client Acme' });
    expect(within(acme).getByText('Billed $100.00 · Unbilled $300.00')).toBeInTheDocument();
    expect(within(acme).getByRole('button', { name: /Generate invoice/ })).toBeInTheDocument();
    const globex = screen.getByRole('article', { name: 'Client Globex' });
    expect(within(globex).getByText('All billed')).toBeInTheDocument();
    expect(within(globex).queryByRole('button', { name: /Generate invoice/ })).not.toBeInTheDocument();
  });

  it('Weekly after paging months shows the week of the same day-of-month, and of today when back in this month', async () => {
    const calls = installFetch({ 'GET /api/reports': REPORT });
    const user = userEvent.setup();
    renderApp(<ReportScreen />);
    await screen.findByText(REPORT.label);
    const last = () => calls.filter((c) => c.path === '/api/reports').at(-1)!;
    const today = formatYmd(new Date());
    await user.click(screen.getByRole('radio', { name: 'Monthly' }));
    await user.click(screen.getByRole('button', { name: 'Previous period' }));
    await user.click(screen.getByRole('radio', { name: 'Weekly' }));
    await waitFor(() => expect(last().query.get('period')).toBe('week'));
    expect(last().query.get('date')).toBe(shiftAnchor('month', today, -1, today));
    await user.click(screen.getByRole('radio', { name: 'Monthly' }));
    await user.click(screen.getByRole('button', { name: 'Next period' }));
    await user.click(screen.getByRole('radio', { name: 'Weekly' }));
    await waitFor(() => expect(last().query.get('period')).toBe('week'));
    expect(last().query.get('date')).toBe(today);
  });

  it('sends tz, period and anchor, and refetches on period, filter and status changes', async () => {
    const calls = installFetch({ 'GET /api/reports': REPORT });
    const user = userEvent.setup();
    renderApp(<ReportScreen />);
    await screen.findByText(REPORT.label);
    const last = () => calls.filter((c) => c.path === '/api/reports').at(-1)!;
    expect(last().query.get('tz')).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(last().query.get('period')).toBe('week');
    expect(last().query.getAll('projects')).toEqual([]);

    await user.click(screen.getByRole('radio', { name: 'Monthly' }));
    await waitFor(() => expect(last().query.get('period')).toBe('month'));
    const anchor = last().query.get('date');
    await user.click(screen.getByRole('button', { name: 'Next period' }));
    await waitFor(() => expect(last().query.get('date')).not.toBe(anchor));

    await user.click(screen.getByRole('radio', { name: 'Unbilled' }));
    await waitFor(() => expect(last().query.get('status')).toBe('unbilled'));

    await user.click(screen.getByRole('checkbox', { name: 'App' }));
    await waitFor(() => expect(last().query.getAll('projects')).toEqual(['1:1', '2:3']));
  });

  it('shows an indeterminate client checkbox and select all / clear', async () => {
    const calls = installFetch({ 'GET /api/reports': REPORT });
    const user = userEvent.setup();
    renderApp(<ReportScreen />);
    await screen.findByText(REPORT.label);
    const acme = screen.getByRole('checkbox', { name: 'Acme' }) as HTMLInputElement;
    expect(acme.checked).toBe(true);
    await user.click(screen.getByRole('checkbox', { name: 'App' }));
    expect(acme.indeterminate).toBe(true);
    // ticking the partly ticked client selects all its projects
    await user.click(acme);
    expect(acme.indeterminate).toBe(false);
    expect(acme.checked).toBe(true);
    // unticking a client clears its projects
    await user.click(acme);
    expect(acme.checked).toBe(false);
    await waitFor(() => expect(calls.filter((c) => c.path === '/api/reports').at(-1)!.query.getAll('projects')).toEqual(['2:3']));
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByText(/No projects selected/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Globex' })).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Select all' }));
    expect(screen.getByRole('checkbox', { name: 'Globex' })).toBeChecked();
    await screen.findByText('5h 30m');
  });

  it('toggles task detail and marks non-billable tasks', async () => {
    const calls = installFetch({
      'GET /api/reports': (c: { query: URLSearchParams }) => {
        if (c.query.get('includeTasks') === 'true') return REPORT;
        return { ...REPORT, clients: REPORT.clients.map((cl) => ({ ...cl, projects: cl.projects.map(({ tasks: _t, ...p }) => p) })) };
      },
    });
    const user = userEvent.setup();
    renderApp(<ReportScreen />);
    await screen.findByText(REPORT.label);
    expect(screen.queryByText('Design')).not.toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Show task detail' }));
    expect(await screen.findByText('Design')).toBeInTheDocument();
    expect(screen.getByText('non-billable')).toBeInTheDocument();
    expect(calls.filter((c) => c.path === '/api/reports').at(-1)!.query.get('includeTasks')).toBe('true');
  });

  it('opens the filters sheet from the Filters button and prints', async () => {
    installFetch({ 'GET /api/reports': REPORT });
    const print = vi.fn();
    window.print = print;
    const user = userEvent.setup();
    renderApp(<ReportScreen />);
    await screen.findByText(REPORT.label);
    const panel = screen.getByRole('complementary', { name: 'Report filters' });
    expect(panel).not.toHaveClass('open');
    await user.click(screen.getByRole('button', { name: /Filters/ }));
    expect(panel).toHaveClass('open');
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(panel).not.toHaveClass('open');
    await user.click(screen.getByRole('button', { name: /Print/ }));
    expect(print).toHaveBeenCalled();
  });

  it('previews an invoice, confirms it, then refetches and links to the invoice', async () => {
    let created = false;
    const calls = installFetch({
      'GET /api/reports': () => (created ? { ...REPORT, clients: [{ ...REPORT.clients[0]!, unbilled: 0, billed: 400 }, REPORT.clients[1]!] } : REPORT),
      'POST /api/invoices/preview': { clientId: 1, client: 'Acme', periodStart: '2026-12-07', periodEnd: '2026-12-13', currency: 'USD', total: 300, lines: [{ entryId: 5, project: 'Website', task: 'Design', startAt: '2026-12-08T09:00:00.000Z', minutes: 150, rate: 120, amount: 300 }] },
      'POST /api/invoices': () => { created = true; return { id: 7, number: 'INV-0007', createdAt: '2026-12-11T10:00:00.000Z', clientId: 1, client: 'Acme', periodStart: '2026-12-07', periodEnd: '2026-12-13', currency: 'USD', total: 300, lines: [] }; },
    });
    const user = userEvent.setup();
    renderApp(<ReportScreen />);
    await screen.findByText(REPORT.label);
    await user.click(screen.getByRole('button', { name: 'Generate invoice for Acme' }));
    const dialog = await screen.findByRole('dialog', { name: /Invoice preview for Acme/ });
    expect(within(dialog).getByText('Website / Design')).toBeInTheDocument();
    expect(within(dialog).getByText(/Period 2026-12-07 to 2026-12-13/)).toBeInTheDocument();
    expect(within(dialog).getAllByText('$300.00').length).toBeGreaterThan(0);
    expect(calls.some((c) => c.path === '/api/invoices' && c.method === 'POST')).toBe(false);
    expect(calls.find((c) => c.path === '/api/invoices/preview')!.body).toMatchObject({ clientId: 1, period: 'week' });

    await user.click(within(dialog).getByRole('button', { name: 'Create invoice' }));
    expect(await screen.findByText(/Invoice INV-0007 created/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View invoice' })).toHaveAttribute('href', '#/invoices/7');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(within(screen.getByRole('article', { name: 'Client Acme' })).getByText('All billed')).toBeInTheDocument());
    expect(calls.filter((c) => c.path === '/api/invoices' && c.method === 'POST')).toHaveLength(1);
  });

  it('shows the server message when invoice creation fails', async () => {
    installFetch({
      'GET /api/reports': REPORT,
      'POST /api/invoices/preview': { clientId: 1, client: 'Acme', periodStart: 'a', periodEnd: 'b', currency: 'USD', total: 0, lines: [] },
      'POST /api/invoices': apiError(409, 'NOTHING_TO_INVOICE', 'Nothing left to invoice for this client'),
    });
    const user = userEvent.setup();
    renderApp(<ReportScreen />);
    await screen.findByText(REPORT.label);
    await user.click(screen.getByRole('button', { name: 'Generate invoice for Acme' }));
    await user.click(await screen.findByRole('button', { name: 'Create invoice' }));
    expect(await screen.findByText('Nothing left to invoice for this client')).toBeInTheDocument();
  });

  it('shows an error banner with the server message, and an empty state', async () => {
    installFetch({ 'GET /api/reports': apiError(400, 'VALIDATION', 'Bad date') });
    renderApp(<ReportScreen />);
    expect(await screen.findByText('Bad date')).toBeInTheDocument();
  });

  it('shows an empty state when nothing was tracked', async () => {
    installFetch({ 'GET /api/reports': { ...REPORT, totals: { minutes: 0, revenue: 0, billed: 0, unbilled: 0 }, clients: [] } });
    renderApp(<ReportScreen />);
    expect(await screen.findByText(/No time tracked in this period/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Monthly' }));
  });
});
