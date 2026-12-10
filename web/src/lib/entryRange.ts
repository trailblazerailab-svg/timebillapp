export type EntryRange = '30d' | '60d' | '6m' | 'all';

export const ENTRY_RANGES: { value: EntryRange; label: string }[] = [
  { value: '30d', label: 'Last 30 days' },
  { value: '60d', label: 'Last 60 days' },
  { value: '6m', label: 'Last 6 months' },
  { value: 'all', label: 'All time' },
];
export const DEFAULT_ENTRY_RANGE: EntryRange = '60d';

/** ISO lower bound for the `from` query, or undefined for All time. */
export function rangeFrom(range: EntryRange, now: Date = new Date()): string | undefined {
  if (range === 'all') return undefined;
  if (range === '6m') {
    const d = new Date(now);
    d.setMonth(d.getMonth() - 6);
    return d.toISOString();
  }
  const days = range === '30d' ? 30 : 60;
  return new Date(now.getTime() - days * 86400000).toISOString();
}

/** Text for the empty state, e.g. "No entries in the last 60 days." */
export function emptyRangeText(range: EntryRange): string {
  if (range === 'all') return 'No entries yet.';
  const label = ENTRY_RANGES.find((r) => r.value === range)!.label.toLowerCase();
  return `No entries in the ${label}.`;
}
