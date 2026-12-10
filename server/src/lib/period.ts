export class BadPeriodError extends Error {}

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      throw new BadPeriodError(`Unknown time zone: ${tz}`);
    }
    fmtCache.set(tz, f);
  }
  return f;
}

export function assertTz(tz: string): void {
  fmt(tz);
}

function parts(ms: number, tz: string) {
  const o: Record<string, number> = {};
  for (const p of fmt(tz).formatToParts(new Date(ms))) {
    if (p.type !== 'literal') o[p.type] = Number(p.value);
  }
  return o as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** Offset of tz from UTC in ms at the given instant (local = utc + offset). */
export function tzOffsetMs(ms: number, tz: string): number {
  const p = parts(ms, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Local calendar date (YYYY-MM-DD) of an instant in tz. */
export function localDate(iso: string | number, tz: string): string {
  const ms = typeof iso === 'number' ? iso : Date.parse(iso);
  const p = parts(ms, tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

function parseDate(date: string): [number, number, number] {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new BadPeriodError(`Invalid date: ${date}`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const chk = new Date(Date.UTC(y, mo - 1, d));
  if (chk.getUTCFullYear() !== y || chk.getUTCMonth() !== mo - 1 || chk.getUTCDate() !== d) {
    throw new BadPeriodError(`Invalid date: ${date}`);
  }
  return [y, mo, d];
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = parseDate(date);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** UTC instant (ms) of local midnight at the start of `date` in tz. */
export function zonedStartOfDay(date: string, tz: string): number {
  const [y, m, d] = parseDate(date);
  const guess = Date.UTC(y, m - 1, d);
  const off1 = tzOffsetMs(guess, tz);
  let t = guess - off1;
  const off2 = tzOffsetMs(t, tz);
  if (off2 !== off1) t = guess - off2;
  return t;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export interface PeriodBounds {
  start: string; // local YYYY-MM-DD inclusive
  end: string; // local YYYY-MM-DD inclusive
  label: string;
  /** UTC ISO instants: entries with fromUtc <= startAt < toUtc belong to the period. */
  fromUtc: string;
  toUtc: string;
}

export function periodFor(period: 'week' | 'month', date: string, tz: string): PeriodBounds {
  assertTz(tz);
  const [y, m, d] = parseDate(date);
  let start: string;
  let end: string;
  if (period === 'week') {
    const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // Monday = 0
    start = addDays(date, -dow);
    end = addDays(start, 6);
  } else {
    start = `${y}-${pad(m)}-01`;
    end = `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
  }
  let label: string;
  if (period === 'month') {
    label = `${MONTHS_LONG[m - 1]} ${y}`;
  } else {
    const [sy, sm, sd] = parseDate(start);
    const [ey, em, ed] = parseDate(end);
    const sDow = DAYS[new Date(Date.UTC(sy, sm - 1, sd)).getUTCDay()];
    const eDow = DAYS[new Date(Date.UTC(ey, em - 1, ed)).getUTCDay()];
    const sPart = `${sDow} ${sd} ${MONTHS[sm - 1]}${sy !== ey ? ' ' + sy : ''}`;
    label = `${sPart} to ${eDow} ${ed} ${MONTHS[em - 1]} ${ey}`;
  }
  return {
    start,
    end,
    label,
    fromUtc: new Date(zonedStartOfDay(start, tz)).toISOString(),
    toUtc: new Date(zonedStartOfDay(addDays(end, 1), tz)).toISOString(),
  };
}
