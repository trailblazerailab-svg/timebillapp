import { useEffect, useRef } from 'react';
import type { ClientLookup, LookupsResponse, StatusFilter } from '@timebill/shared';
import { Segmented } from './Segmented';
import { Toggle } from './Toggle';
import { clearAll, clientState, projectKey, selectAll, toggleClient, toggleProject, type Deselected } from '../lib/filters';

function ClientCheckbox({ client, deselected, onChange }: { client: ClientLookup; deselected: Deselected; onChange: (d: Set<string>) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const state = clientState(client, deselected);
  useEffect(() => { if (ref.current) ref.current.indeterminate = state === 'some'; }, [state]);
  return (
    <li className="filter-client">
      <label className="check">
        <input
          ref={ref}
          type="checkbox"
          checked={state === 'all'}
          aria-checked={state === 'some' ? 'mixed' : state === 'all'}
          onChange={() => onChange(toggleClient(client, deselected, state !== 'all'))}
        />
        <span>{client.name}</span>
      </label>
      <ul>
        {client.projects.map((p) => {
          const key = projectKey(client.id, p.id);
          return (
            <li key={p.id}>
              <label className="check">
                <input type="checkbox" checked={!deselected.has(key)} onChange={(e) => onChange(toggleProject(key, deselected, e.target.checked))} />
                <span>{p.name}</span>
              </label>
            </li>
          );
        })}
      </ul>
    </li>
  );
}

export function FiltersPanel({ lookups, deselected, onDeselected, status, onStatus, includeTasks, onIncludeTasks, open, onClose }: {
  lookups: LookupsResponse;
  deselected: Deselected;
  onDeselected: (d: Set<string>) => void;
  status: StatusFilter;
  onStatus: (s: StatusFilter) => void;
  includeTasks: boolean;
  onIncludeTasks: (v: boolean) => void;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <aside className={open ? 'filters open no-print' : 'filters no-print'} aria-label="Report filters">
      <div className="filters-head">
        <h2>Filters</h2>
        <button type="button" className="btn btn-small filters-done" onClick={onClose}>Done</button>
      </div>
      <Segmented
        label="Status"
        value={status}
        onChange={onStatus}
        options={[{ value: 'all', label: 'All' }, { value: 'billed', label: 'Billed' }, { value: 'unbilled', label: 'Unbilled' }]}
      />
      <Toggle label="Show task detail" checked={includeTasks} onChange={onIncludeTasks} />
      <div className="filters-shortcuts">
        <button type="button" className="btn btn-small" onClick={() => onDeselected(selectAll())}>Select all</button>
        <button type="button" className="btn btn-small" onClick={() => onDeselected(clearAll(lookups))}>Clear</button>
      </div>
      {lookups.clients.length === 0 ? (
        <p className="muted">No clients yet.</p>
      ) : (
        <ul className="filter-tree" aria-label="Clients and projects">
          {lookups.clients.map((c) => (
            <ClientCheckbox key={c.id} client={c} deselected={deselected} onChange={onDeselected} />
          ))}
        </ul>
      )}
    </aside>
  );
}
