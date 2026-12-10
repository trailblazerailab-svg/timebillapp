import type {
  ApiError, Config, CreateManualEntryRequest, EntriesResponse, Entry, Invoice, InvoicePreview, InvoiceRequest,
  InvoicesResponse, LookupsResponse, ReportQuery, ReportResponse, StartTimerRequest, StopTimerResponse,
  TaskLookup, TimerResponse, UpdateEntryRequest, UpdateTaskRequest,
} from '@timebill/shared';

export class ApiClientError extends Error {
  constructor(public code: string, message: string, public status: number) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Something went wrong.';
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiClientError('NETWORK', 'Cannot reach the server. Check that it is running.', 0);
  }
  if (res.status === 204) return undefined as T;
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* empty or non-JSON body */
  }
  if (!res.ok) {
    const err = (data as ApiError | null)?.error;
    throw new ApiClientError(err?.code ?? 'HTTP', err?.message ?? `Request failed (${res.status}).`, res.status);
  }
  return data as T;
}

export function reportQueryString(q: ReportQuery): string {
  const p = new URLSearchParams();
  p.set('period', q.period);
  p.set('date', q.date);
  p.set('tz', q.tz);
  if (q.status) p.set('status', q.status);
  if (q.includeTasks !== undefined) p.set('includeTasks', String(q.includeTasks));
  for (const proj of q.projects ?? []) p.append('projects', proj);
  return p.toString();
}

export const api = {
  getConfig: () => request<Config>('GET', '/api/config'),
  getLookups: () => request<LookupsResponse>('GET', '/api/lookups'),
  updateTask: (id: number, body: UpdateTaskRequest) => request<TaskLookup>('PATCH', `/api/tasks/${id}`, body),

  listEntries: (q: { from?: string; to?: string; clientId?: number } = {}) => {
    const p = new URLSearchParams();
    if (q.from) p.set('from', q.from);
    if (q.to) p.set('to', q.to);
    if (q.clientId !== undefined) p.set('clientId', String(q.clientId));
    const qs = p.toString();
    return request<EntriesResponse>('GET', `/api/entries${qs ? `?${qs}` : ''}`);
  },
  createEntry: (body: CreateManualEntryRequest) => request<Entry>('POST', '/api/entries', body),
  updateEntry: (id: number, body: UpdateEntryRequest) => request<Entry>('PATCH', `/api/entries/${id}`, body),
  deleteEntry: (id: number) => request<void>('DELETE', `/api/entries/${id}`),

  getTimer: () => request<TimerResponse>('GET', '/api/timer'),
  startTimer: (body: StartTimerRequest) => request<TimerResponse>('POST', '/api/timer/start', body),
  pauseTimer: () => request<TimerResponse>('POST', '/api/timer/pause'),
  resumeTimer: () => request<TimerResponse>('POST', '/api/timer/resume'),
  stopTimer: () => request<StopTimerResponse>('POST', '/api/timer/stop'),
  discardTimer: () => request<void>('POST', '/api/timer/discard'),

  getReport: (q: ReportQuery) => request<ReportResponse>('GET', `/api/reports?${reportQueryString(q)}`),

  previewInvoice: (body: InvoiceRequest) => request<InvoicePreview>('POST', '/api/invoices/preview', body),
  createInvoice: (body: InvoiceRequest) => request<Invoice>('POST', '/api/invoices', body),
  listInvoices: () => request<InvoicesResponse>('GET', '/api/invoices'),
  getInvoice: (id: number) => request<Invoice>('GET', `/api/invoices/${id}`),

  /** Plain URL: the SQLite backup is a file download. */
  exportDbUrl: '/api/export/db',
};
