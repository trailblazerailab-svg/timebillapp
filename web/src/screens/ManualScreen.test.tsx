import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { apiError, installFetch, LOOKUPS, renderApp } from '../test/fetchMock';
import { ManualScreen } from './ManualScreen';

const setTimes = (start: string, end: string) => {
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-11' } });
  fireEvent.change(screen.getByLabelText('Start'), { target: { value: start } });
  fireEvent.change(screen.getByLabelText('End'), { target: { value: end } });
};

describe('ManualScreen', () => {
  it('shows live duration and billable amount', async () => {
    installFetch({});
    const user = userEvent.setup();
    renderApp(<ManualScreen />);
    await user.type(screen.getByLabelText('Hourly rate for this task'), '80');
    setTimes('09:00', '10:30');
    expect(screen.getByTestId('duration')).toHaveTextContent('1h 30m');
    expect(screen.getByTestId('amount')).toHaveTextContent('$120.00');
  });

  it('hides the rate field when not billable', async () => {
    installFetch({});
    const user = userEvent.setup();
    renderApp(<ManualScreen />);
    expect(screen.getByLabelText('Hourly rate for this task')).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'Billable' }));
    expect(screen.queryByLabelText('Hourly rate for this task')).not.toBeInTheDocument();
  });

  it('validates end after start and rate when billable, without calling the server', async () => {
    const calls = installFetch({});
    const user = userEvent.setup();
    renderApp(<ManualScreen />);
    await user.type(screen.getByRole('combobox', { name: 'Client' }), 'Acme');
    await user.type(screen.getByRole('combobox', { name: 'Project' }), 'Website');
    await user.type(screen.getByRole('combobox', { name: 'Task' }), 'Brand new');
    setTimes('10:00', '09:00');
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    expect(screen.getByText('End time must be after start time.')).toBeInTheDocument();
    expect(screen.getByText('Enter an hourly rate for a billable task.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('picking an existing task fills rate and billable; a new task keeps typed values', async () => {
    installFetch({});
    const user = userEvent.setup();
    renderApp(<ManualScreen />);
    await user.type(screen.getByRole('combobox', { name: 'Client' }), 'Acme');
    await user.type(screen.getByRole('combobox', { name: 'Project' }), 'Website');
    await user.click(screen.getByRole('button', { name: /show task list/i }));
    await user.click(screen.getByRole('option', { name: 'Development' }));
    expect(screen.getByLabelText('Hourly rate for this task')).toHaveValue(90);
    // existing non-billable task flips the toggle
    await user.click(screen.getByRole('combobox', { name: 'Project' }));
    await user.clear(screen.getByRole('combobox', { name: 'Project' }));
    await user.type(screen.getByRole('combobox', { name: 'Project' }), 'App');
    await user.clear(screen.getByRole('combobox', { name: 'Task' }));
    await user.type(screen.getByRole('combobox', { name: 'Task' }), 'Research');
    expect(screen.getByRole('switch', { name: 'Billable' })).toHaveAttribute('aria-checked', 'false');
  });

  it('narrows project and task lists to the chosen parent', async () => {
    installFetch({});
    const user = userEvent.setup();
    renderApp(<ManualScreen />);
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Client' })).toBeEnabled());
    await user.type(screen.getByRole('combobox', { name: 'Client' }), 'Globex');
    await user.click(screen.getByRole('button', { name: /show project list/i }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Branding']);
    await user.click(screen.getByRole('option', { name: 'Branding' }));
    await user.click(screen.getByRole('button', { name: /show task list/i }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Logo']);
    // new client: empty list below
    await user.clear(screen.getByRole('combobox', { name: 'Client' }));
    await user.type(screen.getByRole('combobox', { name: 'Client' }), 'Newco');
    await user.click(screen.getByRole('button', { name: /show project list/i }));
    expect(screen.getByText('Nothing saved yet. Type a new project.')).toBeInTheDocument();
  });

  it('saves, refetches lookups so new names appear, and shows success', async () => {
    let lookups = LOOKUPS;
    const calls = installFetch({
      'GET /api/lookups': () => lookups,
      'POST /api/entries': (c: { body: any }) => {
        lookups = { clients: [...LOOKUPS.clients, { id: 9, name: c.body.client, projects: [{ id: 9, name: c.body.project, tasks: [{ id: 9, name: c.body.task, billable: true, hourlyRate: 55 }] }] }] };
        return { id: 1 };
      },
    });
    const user = userEvent.setup();
    renderApp(<ManualScreen />);
    await user.type(screen.getByRole('combobox', { name: 'Client' }), 'Zeta Corp');
    expect(screen.getByText('New client. It will be saved to your list.')).toBeInTheDocument();
    await user.type(screen.getByRole('combobox', { name: 'Project' }), 'Launch');
    await user.type(screen.getByRole('combobox', { name: 'Task' }), 'Kickoff');
    await user.type(screen.getByLabelText('Hourly rate for this task'), '55');
    setTimes('09:00', '10:00');
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    expect(await screen.findByText(/Entry saved/)).toBeInTheDocument();
    const post = calls.find((c) => c.method === 'POST')!;
    expect(post.body).toMatchObject({ client: 'Zeta Corp', project: 'Launch', task: 'Kickoff', billable: true, hourlyRate: 55 });
    expect(new Date(post.body.endAt).getTime() - new Date(post.body.startAt).getTime()).toBe(3600000);
    await waitFor(() => expect(calls.filter((c) => c.path === '/api/lookups').length).toBe(2));
    await user.click(screen.getByRole('button', { name: /show client list/i }));
    await waitFor(() => expect(within(screen.getByRole('listbox')).getByText('Zeta Corp')).toBeInTheDocument());
  });

  it('shows the server error message', async () => {
    installFetch({ 'POST /api/entries': apiError(400, 'VALIDATION', 'Entry overlaps another entry') });
    const user = userEvent.setup();
    renderApp(<ManualScreen />);
    await user.type(screen.getByRole('combobox', { name: 'Client' }), 'Acme');
    await user.type(screen.getByRole('combobox', { name: 'Project' }), 'Website');
    await user.type(screen.getByRole('combobox', { name: 'Task' }), 'Design');
    setTimes('09:00', '10:00');
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Entry overlaps another entry');
  });

  it('shows a 409 CONFLICT overlap message next to the time fields, not as a generic banner', async () => {
    const message = 'Overlaps entry #7 (Acme / Website / Design, 09:00-10:00 UTC on 2026-12-11)';
    installFetch({ 'POST /api/entries': apiError(409, 'CONFLICT', message) });
    const user = userEvent.setup();
    renderApp(<ManualScreen />);
    await user.type(screen.getByRole('combobox', { name: 'Client' }), 'Acme');
    await user.type(screen.getByRole('combobox', { name: 'Project' }), 'Website');
    await user.type(screen.getByRole('combobox', { name: 'Task' }), 'Design');
    setTimes('09:30', '10:30');
    await user.click(screen.getByRole('button', { name: 'Save entry' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('These times overlap another entry, so nothing was saved.');
    expect(alert).toHaveTextContent(message);
    expect(alert).not.toHaveClass('banner');
    expect(screen.getByLabelText('Start')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Start')).toHaveAccessibleDescription(/overlap another entry/);
    expect(screen.queryByText(/Entry saved/)).not.toBeInTheDocument();
    // Typed values are kept so the user can fix the times, and the next save clears the message.
    expect(screen.getByLabelText('Start')).toHaveValue('09:30');
  });
});
