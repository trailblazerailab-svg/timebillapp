import type { ReportPeriod } from '@timebill/shared';

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12, 0, 0);
}
export function formatYmd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
/**
 * Move the anchor date one period back (-1) or forward (+1).
 * Rule: the anchor is the day the user is on, so Weekly always shows the week containing it.
 * - Week: move 7 days.
 * - Month: keep the same day-of-month, clamped to the length of the target month (31 Jan -> 28 Feb).
 *   Landing in the current month returns today, so paging away and back restores where the user started.
 */
export function shiftAnchor(period: ReportPeriod, ymd: string, delta: number, today: string = formatYmd(new Date())): string {
  const d = parseYmd(ymd);
  if (period === 'week') {
    d.setDate(d.getDate() + 7 * delta);
    return formatYmd(d);
  }
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + delta);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  const out = formatYmd(d);
  return out.slice(0, 7) === today.slice(0, 7) ? today : out;
}
export function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
