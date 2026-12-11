import { z } from 'zod';
import { assertTz, BadPeriodError } from './lib/period.js';

const name = z.string().trim().min(1, 'required').max(200);
const rate = z.number().finite().min(0).max(1_000_000);
const iso = z
  .string()
  .datetime({ offset: true })
  .transform((s) => new Date(s).toISOString());
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');
const tz = z.string().min(1).refine((v) => {
  try {
    assertTz(v);
    return true;
  } catch (e) {
    if (e instanceof BadPeriodError) return false;
    throw e;
  }
}, 'unknown time zone');
const pair = z.string().regex(/^\d+:\d+$/, 'expected clientId:projectId');
const pairs = z.preprocess((v) => {
  if (v === undefined || v === null || v === '') return undefined;
  const arr = Array.isArray(v) ? v : [v];
  return arr.flatMap((x) => String(x).split(',')).filter((x) => x !== '');
}, z.array(pair).optional());

const fields = {
  client: name,
  project: name,
  task: name,
  billable: z.boolean(),
  hourlyRate: rate.nullish(),
};

export const createEntrySchema = z.object({ ...fields, startAt: iso, endAt: iso });
export const updateEntrySchema = z.object({ ...fields, startAt: iso, endAt: iso }).partial();
export const updateTaskSchema = z.object({ hourlyRate: rate.nullable().optional(), billable: z.boolean().optional() });
export const startTimerSchema = z.object({
  ...fields,
  intendedMin: z.number().finite().positive().max(10_000).nullish(),
  pomodoro: z
    .object({
      totalMin: z.number().finite().positive().max(10_000),
      workMin: z.number().finite().positive().max(10_000),
      breakMin: z.number().finite().positive().max(10_000),
    })
    .nullish(),
});

const bool = z.preprocess((v) => (v === 'true' || v === '1' || v === true ? true : v === 'false' || v === '0' || v === false ? false : v), z.boolean().optional());
export const reportQuerySchema = z.object({
  period: z.enum(['week', 'month']),
  date: dateStr,
  tz,
  projects: pairs,
  status: z.enum(['all', 'billed', 'unbilled']).optional(),
  includeTasks: bool,
});
export const invoiceSchema = z.object({
  clientId: z.number().int().positive(),
  period: z.enum(['week', 'month']),
  date: dateStr,
  tz,
  projects: z.array(pair).optional(),
});
export const entriesQuerySchema = z.object({
  from: iso.optional(),
  to: iso.optional(),
  clientId: z.coerce.number().int().positive().optional(),
});
export const idParam = z.object({ id: z.coerce.number().int().positive() });
