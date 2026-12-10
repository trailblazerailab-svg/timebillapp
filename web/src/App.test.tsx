import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App, parseRoute } from './App';
import { installFetch } from './test/fetchMock';

describe('routing', () => {
  it('parses hash routes', () => {
    expect(parseRoute('')).toEqual({ name: 'timer' });
    expect(parseRoute('#/manual')).toEqual({ name: 'manual' });
    expect(parseRoute('#/invoices')).toEqual({ name: 'invoices' });
    expect(parseRoute('#/invoices/12')).toEqual({ name: 'invoice', id: 12 });
  });
  it('renders the header and nav and switches to manual entry', async () => {
    installFetch({ 'GET /api/timer': { timer: null } });
    window.location.hash = '#/manual';
    render(<App />);
    expect(screen.getByText('TimeBill')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manual entry' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByRole('button', { name: 'Save entry' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start timer' })).not.toBeInTheDocument();
  });
  it('offers a backup download link with an explanation', () => {
    installFetch({ 'GET /api/timer': { timer: null } });
    render(<App />);
    const link = screen.getByRole('link', { name: 'Download backup' });
    expect(link).toHaveAttribute('href', '/api/export/db');
    expect(link).toHaveAttribute('download');
    expect(screen.getByText(/copy of your whole TimeBill database/)).toBeInTheDocument();
  });
});
