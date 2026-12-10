import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Entry } from '@timebill/shared';
import { installFetch, renderApp } from '../test/fetchMock';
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
});
