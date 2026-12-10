import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Entry } from '@timebill/shared';
import { apiError, installFetch, renderApp } from '../test/fetchMock';
import { EntriesScreen } from './EntriesScreen';

const entry = (over: Partial<Entry>): Entry => ({
  id: 1, clientId: 1, client: 'Acme', projectId: 1, project: 'Website', taskId: 1, task: 'Design', billable: true, hourlyRate: 80,
  startAt: '2026-12-10T09:00:00.000Z', endAt: '2026-12-10T10:00:00.000Z', source: 'manual', breaks: [], minutes: 60, amount: 80,
  status: 'unbilled', invoiceId: null, ...over,
});

describe('EntriesScreen', () => {
  it('lists entries; billed ones are read-only with a badge', async () => {
    installFetch({ 'GET /api/entries': { entries: [entry({ id: 1 }), entry({ id: 2, task: 'Development', status: 'billed', invoiceId: 3 })] } });
    renderApp(<EntriesScreen />);
    expect(await screen.findByText('Design')).toBeInTheDocument();
    expect(screen.getByText('Billed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Design entry' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit Development entry' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete Development entry' })).not.toBeInTheDocument();
  });

  it('deletes after confirmation', async () => {
    let list = [entry({ id: 1 })];
    const calls = installFetch({ 'GET /api/entries': () => ({ entries: list }), 'DELETE /api/entries/1': () => { list = []; return undefined; } });
    const user = userEvent.setup();
    renderApp(<EntriesScreen />);
    await user.click(await screen.findByRole('button', { name: 'Delete Design entry' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete entry' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
    expect(await screen.findByText(/No entries in the last/)).toBeInTheDocument();
  });

  it('edits an entry with PATCH', async () => {
    const calls = installFetch({ 'GET /api/entries': { entries: [entry({ id: 1 })] }, 'PATCH /api/entries/1': entry({ id: 1 }) });
    const user = userEvent.setup();
    renderApp(<EntriesScreen />);
    await user.click(await screen.findByRole('button', { name: 'Edit Design entry' }));
    const dialog = screen.getByRole('dialog');
    const task = within(dialog).getByRole('combobox', { name: 'Task' });
    expect(task).toHaveValue('Design');
    await user.clear(task);
    await user.type(task, 'Mockups');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')!.body).toMatchObject({ task: 'Mockups', client: 'Acme' });
  });

  it('shows the overlap message in the edit form on 409 CONFLICT', async () => {
    const message = 'Overlaps entry #2 (Acme / Website / Development, 10:00-11:00 UTC on 2026-12-10)';
    installFetch({ 'GET /api/entries': { entries: [entry({ id: 1 })] }, 'PATCH /api/entries/1': apiError(409, 'CONFLICT', message) });
    const user = userEvent.setup();
    renderApp(<EntriesScreen />);
    await user.click(await screen.findByRole('button', { name: 'Edit Design entry' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  describe('range selector', () => {
    const NOW = new Date('2026-12-11T12:00:00.000Z');
    const day = (n: number) => new Date(NOW.getTime() - n * 86400000).toISOString();

    it('defaults to the last 60 days and queries with the matching from', async () => {
      const calls = installFetch({ 'GET /api/entries': { entries: [] } });
      renderApp(<EntriesScreen />);
      expect(screen.getByRole('combobox', { name: 'Show' })).toHaveValue('60d');
      await screen.findByText(/No entries in the last 60 days/);
      const from = new Date(calls.find((c) => c.path === '/api/entries')!.query.get('from')!).getTime();
      expect(Math.abs(Date.now() - from - 60 * 86400000)).toBeLessThan(5000);
    });

    it('refetches for each range; All time sends no from', async () => {
      const calls = installFetch({ 'GET /api/entries': (c: { query: URLSearchParams }) => ({
        entries: c.query.get('from') ? [entry({ id: 1, task: 'Recent', startAt: day(3), endAt: day(3) })] : [entry({ id: 1, task: 'Recent' }), entry({ id: 2, task: 'Ancient', startAt: '2024-01-05T09:00:00.000Z', endAt: '2024-01-05T10:00:00.000Z' })],
      }) });
      const user = userEvent.setup();
      renderApp(<EntriesScreen />);
      await screen.findByText('Recent');
      expect(screen.queryByText('Ancient')).not.toBeInTheDocument();
      const select = screen.getByRole('combobox', { name: 'Show' });
      expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Last 30 days', 'Last 60 days', 'Last 6 months', 'All time']);
      await user.selectOptions(select, 'All time');
      expect(await screen.findByText('Ancient')).toBeInTheDocument();
      const last = calls.filter((c) => c.path === '/api/entries').at(-1)!;
      expect(last.query.has('from')).toBe(false);
      await user.selectOptions(select, 'Last 30 days');
      await waitFor(() => expect(screen.queryByText('Ancient')).not.toBeInTheDocument());
      const from30 = new Date(calls.filter((c) => c.path === '/api/entries').at(-1)!.query.get('from')!).getTime();
      expect(Math.abs(Date.now() - from30 - 30 * 86400000)).toBeLessThan(5000);
    });

    it('pages a long list with Load more', async () => {
      const many = Array.from({ length: 130 }, (_, i) => entry({ id: i + 1, task: `Task ${i + 1}`, startAt: day(i % 50), endAt: day(i % 50) }));
      installFetch({ 'GET /api/entries': { entries: many } });
      const user = userEvent.setup();
      renderApp(<EntriesScreen />);
      await screen.findByText('Showing 100 of 130 entries');
      expect(screen.getAllByRole('listitem')).toHaveLength(100);
      await user.click(screen.getByRole('button', { name: 'Load more' }));
      expect(screen.getByText('Showing 130 of 130 entries')).toBeInTheDocument();
      expect(screen.getAllByRole('listitem')).toHaveLength(130);
      expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    });
  });
});
