export interface EntryFormValues {
  client: string;
  project: string;
  task: string;
  billable: boolean;
  rate: string;
  date: string;
  start: string;
  end: string;
}
export type EntryErrors = Partial<Record<'client' | 'project' | 'task' | 'rate' | 'time', string>>;

/** Local date + time inputs -> ISO UTC string, or null when either is missing/invalid. */
export function toIso(date: string, time: string): string | null {
  if (!date || !time) return null;
  const d = new Date(`${date}T${time}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** End minus start in minutes (no break field on manual entries). null when not computable. */
export function durationMinutes(date: string, start: string, end: string): number | null {
  const s = toIso(date, start);
  const e = toIso(date, end);
  if (!s || !e) return null;
  return (new Date(e).getTime() - new Date(s).getTime()) / 60000;
}

export function parseRate(rate: string): number | null {
  if (rate.trim() === '') return null;
  const n = Number(rate);
  return Number.isFinite(n) ? n : null;
}

export function billableAmount(minutes: number | null, rate: string, billable: boolean): number | null {
  const r = parseRate(rate);
  if (!billable || minutes == null || minutes <= 0 || r == null) return null;
  return Math.round((minutes / 60) * r * 100) / 100;
}

export function validateNames(v: Pick<EntryFormValues, 'client' | 'project' | 'task' | 'billable' | 'rate'>): EntryErrors {
  const e: EntryErrors = {};
  if (!v.client.trim()) e.client = 'Enter a client.';
  if (!v.project.trim()) e.project = 'Enter a project.';
  if (!v.task.trim()) e.task = 'Enter a task.';
  if (v.billable) {
    const r = parseRate(v.rate);
    if (v.rate.trim() === '') e.rate = 'Enter an hourly rate for a billable task.';
    else if (r == null || r < 0) e.rate = 'Hourly rate must be zero or more.';
  }
  return e;
}

export function validateEntry(v: EntryFormValues): EntryErrors {
  const e = validateNames(v);
  const mins = durationMinutes(v.date, v.start, v.end);
  if (!v.date || !v.start || !v.end) e.time = 'Enter a date, start and end time.';
  else if (mins == null || mins <= 0) e.time = 'End time must be after start time.';
  return e;
}
