const pad = (n: number) => String(n).padStart(2, '0');

export function formatMoney(amount: number, symbol = '$'): string {
  const abs = Math.abs(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${amount < 0 ? '-' : ''}${symbol}${abs}`;
}

/** 90 minutes -> "1h 30m"; 45 -> "45m"; 120 -> "2h". */
export function formatHours(minutes: number): string {
  const total = Math.round(minutes);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** Seconds -> "mm:ss" (minutes may exceed 59). Rounds up so a countdown shows 25:00 at the start. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds - 1e-6));
  return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

export function toDateInput(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function toTimeInput(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function isoToDateInput(iso: string): string {
  return toDateInput(new Date(iso));
}
export function isoToTimeInput(iso: string): string {
  return toTimeInput(new Date(iso));
}
export function formatDateShort(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });
}
export function formatDuration(minutes: number): string {
  return formatHours(minutes);
}
