/**
 * TimeBill API contract. Single source of truth shared by server and web.
 * All timestamps are ISO-8601 UTC strings ("2026-12-11T09:30:00.000Z").
 * Money is a plain number in the configured currency, rounded to 2 decimals.
 * Durations are whole-or-fractional minutes (number).
 */

export interface Config {
  currency: string; // ISO code, default "USD"
  currencySymbol: string; // default "$"
  weekStart: 'monday';
}

export interface ApiError {
  error: { code: string; message: string; details?: unknown };
}
/** Error codes: VALIDATION, NOT_FOUND, CONFLICT, ALREADY_BILLED, NOTHING_TO_INVOICE, TIMER_ACTIVE, NO_TIMER, INTERNAL */

/* ---------- Lookups (dropdown data) ---------- */
export interface TaskLookup {
  id: number;
  name: string;
  billable: boolean;
  hourlyRate: number | null; // stored on the task record (spec item 18)
}
export interface ProjectLookup {
  id: number;
  name: string;
  tasks: TaskLookup[];
}
export interface ClientLookup {
  id: number;
  name: string;
  projects: ProjectLookup[];
}
export interface LookupsResponse {
  clients: ClientLookup[];
}

/* ---------- Entries ---------- */
export type EntrySource = 'timer' | 'manual';
export type BillingStatus = 'unbilled' | 'billed'; // billed === invoiced (spec item 22)

export interface BreakSegment {
  kind: 'break' | 'pause';
  startAt: string;
  endAt: string;
}

export interface Entry {
  id: number;
  clientId: number;
  client: string;
  projectId: number;
  project: string;
  taskId: number;
  task: string;
  billable: boolean;
  /** Task's current rate, or the rate snapshot on the invoice once billed. */
  hourlyRate: number | null;
  startAt: string;
  endAt: string;
  source: EntrySource;
  breaks: BreakSegment[];
  /** Derived: (endAt - startAt) - sum(breaks), in minutes. Never stored. */
  minutes: number;
  /** minutes/60 * hourlyRate when billable, else 0. */
  amount: number;
  status: BillingStatus;
  invoiceId: number | null;
}

/** Free-text names: unknown names are created on write (spec items 3, 4). */
export interface EntryFields {
  client: string;
  project: string;
  task: string;
  billable: boolean;
  /** Required when billable. Saved on the task record. Ignored when not billable. */
  hourlyRate?: number | null;
}

export interface CreateManualEntryRequest extends EntryFields {
  startAt: string;
  endAt: string;
}
export type UpdateEntryRequest = Partial<CreateManualEntryRequest>;
export interface EntriesResponse {
  entries: Entry[];
}

/* ---------- Tasks ---------- */
export interface UpdateTaskRequest {
  hourlyRate?: number | null;
  billable?: boolean; // 409 ALREADY_BILLED if the task has any billed entry
}

/* ---------- Timer ---------- */
export interface PomodoroPlan {
  totalMin: number; // intended duration the user commits to
  workMin: number;
  breakMin: number;
}

export type TimerStatus = 'running' | 'paused';
export type TimerPhase = 'work' | 'break';

export interface ActiveTimer extends EntryFields {
  startedAt: string;
  status: TimerStatus;
  /** Intended duration (Focus-style). null = open-ended stopwatch. */
  intendedMin: number | null;
  pomodoro: PomodoroPlan | null; // when set, intendedMin === pomodoro.totalMin
  /** Completed + current pause intervals (current one has endAt = null). */
  pauses: { startAt: string; endAt: string | null }[];
  /**
   * Pomodoro phase math is done in ACTIVE time (wall time minus pauses).
   * Server computes these for the given serverNow so the UI only renders.
   */
  serverNow: string;
  activeSeconds: number; // elapsed active time (work + pomodoro breaks), excludes pauses
  phase: TimerPhase | null; // null when no pomodoro
  phaseIndex: number; // 1-based work block number, 0 when no pomodoro
  phaseRemainingSeconds: number | null; // null when no pomodoro
  remainingSeconds: number | null; // of intended duration, null when open-ended
  finished: boolean; // intended duration reached (timer keeps running until stopped)
}
export interface TimerResponse {
  timer: ActiveTimer | null;
}
export interface StartTimerRequest extends EntryFields {
  intendedMin?: number | null;
  pomodoro?: PomodoroPlan | null;
}
export interface StopTimerResponse {
  entry: Entry;
}

/* ---------- Reports ---------- */
export type ReportPeriod = 'week' | 'month';
export type StatusFilter = 'all' | 'billed' | 'unbilled';

export interface ReportQuery {
  period: ReportPeriod;
  date: string; // YYYY-MM-DD anchor date in the user's timezone
  tz: string; // IANA zone, e.g. "America/New_York"
  /** Selected "clientId:projectId" pairs (pivot checkboxes). Empty/omitted = all. */
  projects?: string[];
  status?: StatusFilter;
  includeTasks?: boolean;
}

export interface Totals {
  minutes: number;
  revenue: number; // billable amount (billed + unbilled)
  billed: number;
  unbilled: number;
}
export interface ReportTask extends Totals {
  taskId: number;
  name: string;
  billable: boolean;
}
export interface ReportProject extends Totals {
  projectId: number;
  name: string;
  tasks?: ReportTask[]; // only when includeTasks
}
export interface ReportClient extends Totals {
  clientId: number;
  name: string;
  projects: ReportProject[];
}
export interface ReportResponse {
  period: ReportPeriod;
  start: string; // local YYYY-MM-DD, inclusive (Monday for week, 1st for month)
  end: string; // local YYYY-MM-DD, inclusive
  label: string; // e.g. "Mon 7 Dec to Sun 13 Dec 2026" or "December 2026"
  currency: string;
  totals: Totals;
  clients: ReportClient[];
}

/* ---------- Invoices ---------- */
export interface InvoiceRequest {
  clientId: number;
  /** Same period scope as the report that is on screen (spec items 39, 41). */
  period: ReportPeriod;
  date: string;
  tz: string;
  projects?: string[]; // "clientId:projectId" filter, optional
}
export interface InvoiceLine {
  entryId: number;
  project: string;
  task: string;
  startAt: string;
  minutes: number;
  rate: number; // snapshot at invoice time (spec item 19)
  amount: number;
}
export interface InvoicePreview {
  clientId: number;
  client: string;
  periodStart: string;
  periodEnd: string;
  currency: string;
  lines: InvoiceLine[];
  total: number;
}
export interface Invoice extends InvoicePreview {
  id: number;
  number: string; // "INV-0001"
  createdAt: string;
}
export interface InvoicesResponse {
  invoices: Omit<Invoice, 'lines'>[];
}
