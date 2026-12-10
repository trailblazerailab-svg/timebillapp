/** Round a money value to 2 decimals (half away from zero, tolerant of float noise). */
export function round2(n: number): number {
  return Math.round(n * 100 + Math.sign(n) * 1e-8) / 100;
}

/** Round minutes to 4 decimals so one second (0.0167 min) is preserved. */
export function round4(n: number): number {
  return Math.round(n * 10000 + Math.sign(n) * 1e-8) / 10000;
}

export function msToMinutes(ms: number): number {
  return round4(ms / 60000);
}

/** Amount for a duration in ms at an hourly rate, rounded to 2 decimals. */
export function amountFor(ms: number, rate: number | null | undefined): number {
  if (rate == null) return 0;
  return round2((ms / 3600000) * rate);
}
