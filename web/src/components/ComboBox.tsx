import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronIcon } from './Icons';
import { norm } from '../lib/lookups';

export interface ComboBoxProps {
  label: string;
  kind: 'client' | 'project' | 'task';
  value: string;
  options: string[];
  onChange: (value: string) => void;
  /** Called when the user chooses a row (not on every keystroke). */
  onPick?: (value: string) => void;
  emptyText: string;
  disabled?: boolean;
  error?: string;
}

interface Row { type: 'option' | 'add'; text: string }

export function ComboBox({ label, kind, value, options, onChange, onPick, emptyText, disabled, error }: ComboBoxProps) {
  const uid = useId();
  const inputId = `${uid}-input`;
  const listId = `${uid}-list`;
  const hintId = `${uid}-hint`;
  const errId = `${uid}-err`;
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [filtering, setFiltering] = useState(false);
  const [active, setActive] = useState(-1);

  const q = norm(value);
  const exact = options.some((o) => norm(o) === q);
  const isNew = q !== '' && !exact;
  const shown = filtering && q ? options.filter((o) => norm(o).includes(q)) : options;
  const rows: Row[] = [
    ...shown.map((text): Row => ({ type: 'option', text })),
    ...(isNew ? [{ type: 'add', text: value.trim() } as Row] : []),
  ];

  // While typing, the list is only worth showing when something matches. A brand-new name gets the inline
  // "New <kind>" hint instead of a popup that would cover the fields below (the Billable toggle).
  const visible = open && !(filtering && shown.length === 0);
  const close = () => { setOpen(false); setActive(-1); };
  const pick = (row: Row) => {
    onChange(row.text);
    onPick?.(row.text);
    close();
  };
  const optId = (i: number) => `${uid}-opt-${i}`;

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!visible) { setOpen(true); setFiltering(false); setActive(-1); return; }
      if (rows.length === 0) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (a + step + rows.length) % rows.length);
    } else if (e.key === 'Enter') {
      if (visible) {
        e.preventDefault();
        const row = rows[active];
        if (row) pick(row); else close();
      } else if (open) {
        close();
      }
    } else if (e.key === 'Tab') {
      if (open) close();
    } else if (e.key === 'Escape') {
      if (visible) { e.preventDefault(); e.stopPropagation(); close(); }
    }
  };

  const toggle = () => {
    if (visible) { close(); return; }
    setFiltering(false);
    setOpen(true);
    inputRef.current?.focus();
  };

  const describedBy = [isNew ? hintId : '', error ? errId : ''].filter(Boolean).join(' ') || undefined;

  return (
    <div
      className="field combo"
      ref={wrapRef}
      onBlur={(e) => { if (!wrapRef.current?.contains(e.relatedTarget as Node | null)) close(); }}
    >
      <label htmlFor={inputId}>{label}</label>
      <div className="combo-control">
        <input
          id={inputId}
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={visible}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={visible && active >= 0 ? optId(active) : undefined}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          autoComplete="off"
          disabled={disabled}
          value={value}
          onChange={(e) => { onChange(e.target.value); setOpen(true); setFiltering(true); setActive(-1); }}
          onKeyDown={onKeyDown}
        />
        <button type="button" className="combo-chevron" tabIndex={-1} aria-label={`Show ${kind} list`} aria-expanded={visible} aria-controls={listId} disabled={disabled} onClick={toggle}>
          <ChevronIcon />
        </button>
        {visible && (
          <div className="combo-pop">
            {options.length === 0 && <p className="combo-empty">{emptyText}</p>}
            <ul id={listId} role="listbox" aria-label={`${label} suggestions`} hidden={rows.length === 0}>
              {rows.map((row, i) => (
                <li
                  key={`${row.type}-${row.text}`}
                  id={optId(i)}
                  role="option"
                  aria-selected={i === active}
                  className={`combo-opt${i === active ? ' active' : ''}${row.type === 'add' ? ' add' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(row)}
                >
                  {row.type === 'add' ? `Add "${row.text}" as new ${kind}` : row.text}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {isNew && <p className="hint" id={hintId}>{`New ${kind}. It will be saved to your list.`}</p>}
      {error && <p className="field-error" id={errId}>{error}</p>}
    </div>
  );
}
