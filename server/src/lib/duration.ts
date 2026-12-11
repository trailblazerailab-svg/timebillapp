import { msToMinutes } from './money.js';

export interface Span {
  startAt: string;
  endAt: string;
}

/**
 * Total length of the union of `spans`, clipped to [clipStart, clipEnd] (ms).
 * Overlapping spans are merged so nothing is subtracted twice.
 */
export function unionMs(spans: Span[], clipStart: number, clipEnd: number): number {
  const iv = spans
    .map((s) => [Math.max(Date.parse(s.startAt), clipStart), Math.min(Date.parse(s.endAt), clipEnd)] as const)
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  let total = 0;
  let curS = -Infinity;
  let curE = -Infinity;
  for (const [a, b] of iv) {
    if (a > curE) {
      if (curE > curS) total += curE - curS;
      curS = a;
      curE = b;
    } else if (b > curE) {
      curE = b;
    }
  }
  if (curE > curS) total += curE - curS;
  return total;
}

/** Duration = end - start - (breaks and pauses). Never stored. */
export function durationMs(startAt: string, endAt: string, segments: Span[] = []): number {
  const s = Date.parse(startAt);
  const e = Date.parse(endAt);
  if (!(e > s)) return 0;
  return e - s - unionMs(segments, s, e);
}

export function durationMinutes(startAt: string, endAt: string, segments: Span[] = []): number {
  return msToMinutes(durationMs(startAt, endAt, segments));
}
