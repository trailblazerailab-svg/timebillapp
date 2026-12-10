import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ComboBox } from './ComboBox';

function Harness({ options = ['Acme', 'Globex'], initial = '', onPick }: { options?: string[]; initial?: string; onPick?: (v: string) => void }) {
  const [v, setV] = useState(initial);
  return <ComboBox label="Client" kind="client" value={v} options={options} onChange={setV} onPick={onPick} emptyText="Nothing saved yet. Type a new client." />;
}

describe('ComboBox', () => {
  it('has combobox semantics and opens from the chevron', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const input = screen.getByRole('combobox', { name: 'Client' });
    expect(input).toHaveAttribute('aria-expanded', 'false');
    await user.click(screen.getByRole('button', { name: /show client list/i }));
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Acme', 'Globex']);
  });

  it('picks an existing value and calls onPick', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(<Harness onPick={onPick} />);
    await user.click(screen.getByRole('button', { name: /show client list/i }));
    await user.click(screen.getByRole('option', { name: 'Globex' }));
    expect(screen.getByRole('combobox')).toHaveValue('Globex');
    expect(onPick).toHaveBeenCalledWith('Globex');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('filters while typing and offers an add row plus hint for unknown text', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const input = screen.getByRole('combobox');
    await user.type(input, 'glo');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Globex', 'Add "glo" as new client']);
    expect(screen.getByText('New client. It will be saved to your list.')).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, 'Zeta');
    // Nothing matches: no popup while typing (it would cover the fields below); the inline hint says it is new.
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('New client. It will be saved to your list.')).toBeInTheDocument();
    // The chevron still offers the explicit add row.
    await user.click(screen.getByRole('button', { name: /show client list/i }));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['Acme', 'Globex', 'Add "Zeta" as new client']);
  });

  it('shows no hint or add row for an existing value (case-insensitive)', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole('combobox'), 'ACME');
    expect(screen.queryByText(/It will be saved/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Add "/)).not.toBeInTheDocument();
  });

  it('keeps free text when the add row is chosen', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole('combobox'), 'Zeta');
    await user.click(screen.getByRole('button', { name: /show client list/i }));
    await user.click(screen.getByRole('option', { name: 'Add "Zeta" as new client' }));
    expect(screen.getByRole('combobox')).toHaveValue('Zeta');
    expect(screen.getByText('New client. It will be saved to your list.')).toBeInTheDocument();
  });

  it('shows the empty message for a narrowed empty list', async () => {
    const user = userEvent.setup();
    render(<Harness options={[]} />);
    await user.click(screen.getByRole('button', { name: /show client list/i }));
    expect(screen.getByText('Nothing saved yet. Type a new client.')).toBeInTheDocument();
    expect(screen.queryAllByRole('option')).toHaveLength(0);
  });

  it('supports arrows, enter and escape', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.keyboard('{ArrowDown}');
    expect(input).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{ArrowDown}{ArrowDown}');
    const active = screen.getAllByRole('option').find((o) => o.getAttribute('aria-selected') === 'true');
    expect(active).toHaveTextContent('Globex');
    expect(input).toHaveAttribute('aria-activedescendant', active!.id);
    await user.keyboard('{Enter}');
    expect(input).toHaveValue('Globex');
    expect(input).toHaveAttribute('aria-expanded', 'false');
    await user.keyboard('{ArrowDown}');
    expect(input).toHaveAttribute('aria-expanded', 'true');
    await user.keyboard('{Escape}');
    expect(input).toHaveAttribute('aria-expanded', 'false');
  });

  describe('closing the popup', () => {
    const typeMatch = async () => {
      const user = userEvent.setup();
      render(<><Harness /><button type="button">Next field</button></>);
      const input = screen.getByRole('combobox');
      await user.type(input, 'glo');
      expect(screen.getByRole('listbox')).toBeInTheDocument();
      return { user, input };
    };
    it('closes on Tab', async () => {
      const { user, input } = await typeMatch();
      await user.keyboard('{Tab}');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      expect(input).toHaveAttribute('aria-expanded', 'false');
      expect(screen.getByRole('button', { name: 'Next field' })).toHaveFocus();
    });
    it('closes when focus moves elsewhere', async () => {
      const { user } = await typeMatch();
      await user.click(screen.getByRole('button', { name: 'Next field' }));
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
    it('closes after Enter and keeps the typed text', async () => {
      const { user, input } = await typeMatch();
      await user.keyboard('{Enter}');
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
      expect(input).toHaveValue('glo');
    });
    it('closes after Enter when only the hint is showing', async () => {
      const user = userEvent.setup();
      render(<Harness />);
      const input = screen.getByRole('combobox');
      await user.type(input, 'Zeta{Enter}');
      expect(input).toHaveAttribute('aria-expanded', 'false');
      await user.keyboard('{ArrowDown}');
      expect(screen.getByRole('listbox')).toBeInTheDocument();
    });
  });
});
