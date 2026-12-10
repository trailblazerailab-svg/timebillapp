import { useState } from 'react';
import type { LookupsResponse } from '@timebill/shared';
import { ComboBox } from './ComboBox';
import { Toggle } from './Toggle';
import { clientNames, findTask, norm, projectNames, taskNames } from '../lib/lookups';
import type { EntryErrors } from '../lib/entryForm';

export interface EntryFieldsState {
  client: string;
  project: string;
  task: string;
  billable: boolean;
  rate: string;
  setClient: (v: string) => void;
  pickClient: (v: string) => void;
  setProject: (v: string) => void;
  pickProject: (v: string) => void;
  setTask: (v: string) => void;
  setBillable: (v: boolean) => void;
  setRate: (v: string) => void;
  reset: () => void;
}

interface Initial { client?: string; project?: string; task?: string; billable?: boolean; rate?: string }

/** State and rules shared by the timer and manual forms (narrowing, task rate autofill). */
export function useEntryFields(lookups: LookupsResponse, initial: Initial = {}): EntryFieldsState {
  const [client, setClientRaw] = useState(initial.client ?? '');
  const [project, setProjectRaw] = useState(initial.project ?? '');
  const [task, setTaskRaw] = useState(initial.task ?? '');
  const [billable, setBillable] = useState(initial.billable ?? true);
  const [rate, setRate] = useState(initial.rate ?? '');

  const setTask = (v: string) => {
    setTaskRaw(v);
    // An existing task brings its stored rate and billable flag; a new task keeps what was typed.
    const t = findTask(lookups, client, project, v);
    if (t) {
      setBillable(t.billable);
      setRate(t.hourlyRate == null ? '' : String(t.hourlyRate));
    }
  };

  return {
    client, project, task, billable, rate,
    setClient: setClientRaw,
    pickClient: (v) => {
      if (norm(v) !== norm(client)) { setProjectRaw(''); setTaskRaw(''); }
    },
    setProject: setProjectRaw,
    pickProject: (v) => {
      if (norm(v) !== norm(project)) setTaskRaw('');
    },
    setTask,
    setBillable,
    setRate,
    reset: () => { setClientRaw(''); setProjectRaw(''); setTaskRaw(''); setRate(''); setBillable(true); },
  };
}

export function EntryFields({ f, lookups, symbol, errors = {}, disabled }: {
  f: EntryFieldsState; lookups: LookupsResponse; symbol: string; errors?: EntryErrors; disabled?: boolean;
}) {
  return (
    <>
      <ComboBox
        label="Client" kind="client" value={f.client} options={clientNames(lookups)}
        onChange={f.setClient} onPick={f.pickClient} emptyText="Nothing saved yet. Type a new client."
        error={errors.client} disabled={disabled}
      />
      <ComboBox
        label="Project" kind="project" value={f.project} options={projectNames(lookups, f.client)}
        onChange={f.setProject} onPick={f.pickProject} emptyText="Nothing saved yet. Type a new project."
        error={errors.project} disabled={disabled}
      />
      <ComboBox
        label="Task" kind="task" value={f.task} options={taskNames(lookups, f.client, f.project)}
        onChange={f.setTask} emptyText="Nothing saved yet. Type a new task."
        error={errors.task} disabled={disabled}
      />
      <Toggle label="Billable" checked={f.billable} onChange={f.setBillable} disabled={disabled} />
      {f.billable && (
        <div className="field">
          <label htmlFor="rate-input">Hourly rate for this task</label>
          <div className="input-prefix">
            <span aria-hidden="true">{symbol}</span>
            <input
              id="rate-input" type="number" inputMode="decimal" min="0" step="0.01"
              value={f.rate} disabled={disabled}
              onChange={(e) => f.setRate(e.target.value)}
              aria-invalid={errors.rate ? true : undefined}
              aria-describedby={errors.rate ? 'rate-err' : undefined}
            />
          </div>
          {errors.rate && <p className="field-error" id="rate-err">{errors.rate}</p>}
        </div>
      )}
    </>
  );
}
