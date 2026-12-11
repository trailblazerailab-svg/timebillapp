import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

// process.getBuiltinModule works in ESM and CJS bundles (no import.meta) and Vite/Vitest do not rewrite it.
const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');
export type Db = DatabaseSyncType;

const MIGRATIONS: string[] = [
  `
  CREATE TABLE client (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL UNIQUE
  );
  CREATE TABLE project (
    id INTEGER PRIMARY KEY,
    client_id INTEGER NOT NULL REFERENCES client(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL,
    UNIQUE (client_id, name_key)
  );
  CREATE TABLE task (
    id INTEGER PRIMARY KEY,
    project_id INTEGER NOT NULL REFERENCES project(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL,
    billable INTEGER NOT NULL DEFAULT 1 CHECK (billable IN (0, 1)),
    hourly_rate REAL CHECK (hourly_rate IS NULL OR hourly_rate >= 0),
    UNIQUE (project_id, name_key)
  );
  CREATE TABLE invoice (
    id INTEGER PRIMARY KEY,
    number TEXT NOT NULL UNIQUE,
    client_id INTEGER NOT NULL REFERENCES client(id),
    created_at TEXT NOT NULL,
    period_start TEXT NOT NULL,
    period_end TEXT NOT NULL,
    total REAL NOT NULL
  );
  CREATE TABLE time_entry (
    id INTEGER PRIMARY KEY,
    task_id INTEGER NOT NULL REFERENCES task(id),
    start_at TEXT NOT NULL,
    end_at TEXT NOT NULL,
    source TEXT NOT NULL CHECK (source IN ('timer', 'manual')),
    pomodoro_work_min REAL,
    pomodoro_break_min REAL,
    status TEXT NOT NULL DEFAULT 'unbilled' CHECK (status IN ('unbilled', 'billed')),
    invoice_id INTEGER REFERENCES invoice(id),
    created_at TEXT NOT NULL
  );
  CREATE INDEX idx_time_entry_start ON time_entry(start_at);
  CREATE INDEX idx_time_entry_task ON time_entry(task_id);
  CREATE TABLE break_segment (
    id INTEGER PRIMARY KEY,
    time_entry_id INTEGER NOT NULL REFERENCES time_entry(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('break', 'pause')),
    start_at TEXT NOT NULL,
    end_at TEXT NOT NULL
  );
  CREATE INDEX idx_break_entry ON break_segment(time_entry_id);
  CREATE TABLE invoice_line (
    id INTEGER PRIMARY KEY,
    invoice_id INTEGER NOT NULL REFERENCES invoice(id) ON DELETE CASCADE,
    time_entry_id INTEGER NOT NULL UNIQUE REFERENCES time_entry(id),
    minutes REAL NOT NULL,
    rate_snapshot REAL NOT NULL,
    amount REAL NOT NULL
  );
  CREATE TABLE active_timer (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    task_id INTEGER NOT NULL REFERENCES task(id),
    started_at TEXT NOT NULL,
    intended_min REAL,
    pomodoro_total_min REAL,
    pomodoro_work_min REAL,
    pomodoro_break_min REAL
  );
  CREATE TABLE timer_pause (
    id INTEGER PRIMARY KEY,
    start_at TEXT NOT NULL,
    end_at TEXT
  );
  `,
];

/** On Vercel only /tmp is writable (and it is not persistent). */
export const DEFAULT_DB_FILE = process.env.VERCEL ? '/tmp/timebill.db' : 'data/timebill.db';

export function openDb(file: string = process.env.TIMEBILL_DB || DEFAULT_DB_FILE): Db {
  if (file !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  }
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  migrate(db);
  return db;
}

export function migrate(db: Db): void {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number };
  let v = row.user_version;
  while (v < MIGRATIONS.length) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[v]!);
      v += 1;
      db.exec(`PRAGMA user_version = ${v}`);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
}

// Typed query helpers (node:sqlite returns loosely typed rows).
type Param = string | number | bigint | null | Uint8Array;
export function all<T>(db: Db, sql: string, ...params: Param[]): T[] {
  return db.prepare(sql).all(...params) as unknown as T[];
}
export function get<T>(db: Db, sql: string, ...params: Param[]): T | undefined {
  return db.prepare(sql).get(...params) as unknown as T | undefined;
}
export function run(db: Db, sql: string, ...params: Param[]): number {
  return Number(db.prepare(sql).run(...params).lastInsertRowid);
}

/** Run fn atomically. Nested calls use savepoints. IMMEDIATE takes the write lock up front. */
const depth = new WeakMap<Db, number>();
export function tx<T>(db: Db, fn: () => T): T {
  const d = depth.get(db) ?? 0;
  const sp = `sp${d}`;
  db.exec(d === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${sp}`);
  depth.set(db, d + 1);
  try {
    const r = fn();
    depth.set(db, d);
    db.exec(d === 0 ? 'COMMIT' : `RELEASE ${sp}`);
    return r;
  } catch (e) {
    depth.set(db, d);
    db.exec(d === 0 ? 'ROLLBACK' : `ROLLBACK TO ${sp}; RELEASE ${sp}`);
    throw e;
  }
}
