import type { ReportPeriod } from '@timebill/shared';

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12, 0, 0);
}
export function formatYmd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
/** Move the anchor date one period back (-1) or forward (+1). Month moves land on the 1st. */
export function shiftAnchor(period: ReportPeriod, ymd: string, delta: number): string {
  const d = parseYmd(ymd);
  if (period === 'week') {
    d.setDate(d.getDate() + 7 * delta);
  } else {
    d.setDate(1);
    d.setMonth(d.getMonth() + delta);
  }
  return formatYmd(d);
}
export function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
