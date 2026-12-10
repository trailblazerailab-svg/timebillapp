import { describe, expect, it } from 'vitest';
import { emptyRangeText, rangeFrom } from './entryRange';

const NOW = new Date('2026-12-11T12:00:00.000Z');

describe('entry ranges', () => {
  it('computes the from bound', () => {
    expect(rangeFrom('30d', NOW)).toBe('2026-11-11T12:00:00.000Z');
    expect(rangeFrom('60d', NOW)).toBe('2026-10-12T12:00:00.000Z');
    expect(new Date(rangeFrom('6m', NOW)!).getUTCMonth()).toBe(5); // June
    expect(rangeFrom('all', NOW)).toBeUndefined();
  });
  it('words the empty state', () => {
    expect(emptyRangeText('60d')).toBe('No entries in the last 60 days.');
    expect(emptyRangeText('6m')).toBe('No entries in the last 6 months.');
    expect(emptyRangeText('all')).toBe('No entries yet.');
  });
});
