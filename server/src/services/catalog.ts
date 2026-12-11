import type { ClientLookup, EntryFields, LookupsResponse, TaskLookup, UpdateTaskRequest } from '@timebill/shared';
import { all, get, run, tx, type Db } from '../db.js';
import { AppError } from '../errors.js';

interface TaskRow {
  id: number;
  project_id: number;
  name: string;
  billable: number;
  hourly_rate: number | null;
}

const key = (s: string) => s.trim().toLowerCase();

export function taskToLookup(r: TaskRow): TaskLookup {
  return { id: r.id, name: r.name, billable: r.billable === 1, hourlyRate: r.hourly_rate };
}

export function getTaskRow(db: Db, id: number): TaskRow | undefined {
  return get<TaskRow>(db, 'SELECT id, project_id, name, billable, hourly_rate FROM task WHERE id = ?', id);
}

export function hasBilledEntries(db: Db, taskId: number): boolean {
  return !!get(db, "SELECT 1 AS x FROM time_entry WHERE task_id = ? AND status = 'billed' LIMIT 1", taskId);
}

export function getLookups(db: Db): LookupsResponse {
  const clients = all<{ id: number; name: string }>(db, 'SELECT id, name FROM client ORDER BY name_key');
  const projects = all<{ id: number; client_id: number; name: string }>(
    db,
    'SELECT id, client_id, name FROM project ORDER BY name_key',
  );
  const tasks = all<TaskRow>(db, 'SELECT id, project_id, name, billable, hourly_rate FROM task ORDER BY name_key');
  const out: ClientLookup[] = clients.map((c) => ({
    id: c.id,
    name: c.name,
    projects: projects
      .filter((p) => p.client_id === c.id)
      .map((p) => ({
        id: p.id,
        name: p.name,
        tasks: tasks.filter((t) => t.project_id === p.id).map(taskToLookup),
      })),
  }));
  return { clients: out };
}

/**
 * Create-on-write resolution of client/project/task names (case-insensitive,
 * existing casing kept). Stores a supplied rate on the task. Atomic.
 *
 * `billable` undefined keeps the existing task's flag; for a new task it falls
 * back to `defaultBillable`.
 */
export interface ResolveInput extends Omit<EntryFields, 'billable'> {
  billable?: boolean;
}
export function resolveTask(db: Db, f: ResolveInput, defaultBillable = true): TaskLookup {
  return tx(db, () => {
    let client = get<{ id: number }>(db, 'SELECT id FROM client WHERE name_key = ?', key(f.client));
    const clientId = client?.id ?? run(db, 'INSERT INTO client (name, name_key) VALUES (?, ?)', f.client.trim(), key(f.client));
    const project = get<{ id: number }>(
      db,
      'SELECT id FROM project WHERE client_id = ? AND name_key = ?',
      clientId,
      key(f.project),
    );
    const projectId =
      project?.id ??
      run(db, 'INSERT INTO project (client_id, name, name_key) VALUES (?, ?, ?)', clientId, f.project.trim(), key(f.project));
    let task = get<TaskRow>(
      db,
      'SELECT id, project_id, name, billable, hourly_rate FROM task WHERE project_id = ? AND name_key = ?',
      projectId,
      key(f.task),
    );
    const suppliedRate = f.hourlyRate == null ? null : f.hourlyRate;
    if (!task) {
      const billable = f.billable ?? defaultBillable;
      if (billable && suppliedRate == null) {
        throw new AppError('VALIDATION', 'An hourly rate is required for a billable task');
      }
      const id = run(
        db,
        'INSERT INTO task (project_id, name, name_key, billable, hourly_rate) VALUES (?, ?, ?, ?, ?)',
        projectId,
        f.task.trim(),
        key(f.task),
        billable ? 1 : 0,
        billable ? suppliedRate : null,
      );
      return taskToLookup(getTaskRow(db, id)!);
    }
    const wantBillable = f.billable ?? task.billable === 1;
    if (wantBillable !== (task.billable === 1)) {
      if (hasBilledEntries(db, task.id)) {
        throw new AppError('ALREADY_BILLED', 'This task has billed entries, so its billable flag cannot change');
      }
      db.prepare('UPDATE task SET billable = ? WHERE id = ?').run(wantBillable ? 1 : 0, task.id);
    }
    if (wantBillable) {
      if (suppliedRate != null) {
        db.prepare('UPDATE task SET hourly_rate = ? WHERE id = ?').run(suppliedRate, task.id);
      } else if (task.hourly_rate == null) {
        throw new AppError('VALIDATION', 'An hourly rate is required for a billable task');
      }
    }
    return taskToLookup(getTaskRow(db, task.id)!);
  });
}

export function updateTask(db: Db, id: number, req: UpdateTaskRequest): TaskLookup {
  return tx(db, () => {
    const task = getTaskRow(db, id);
    if (!task) throw new AppError('NOT_FOUND', 'Task not found');
    const billable = req.billable ?? task.billable === 1;
    const rate = req.hourlyRate !== undefined ? req.hourlyRate : task.hourly_rate;
    if (billable !== (task.billable === 1) && hasBilledEntries(db, id)) {
      throw new AppError('ALREADY_BILLED', 'This task has billed entries, so its billable flag cannot change');
    }
    if (billable && rate == null) {
      throw new AppError('VALIDATION', 'An hourly rate is required for a billable task');
    }
    db.prepare('UPDATE task SET billable = ?, hourly_rate = ? WHERE id = ?').run(billable ? 1 : 0, rate, id);
    return taskToLookup(getTaskRow(db, id)!);
  });
}
