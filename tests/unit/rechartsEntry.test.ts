import { describe, it, expect } from 'vitest';
import {
  clickedEntryNumber,
  clickedEntryString,
} from '@/components/appointments/rechartsEntry';

// Recharts passes the clicked datum to a bar's onClick. The shape differs by
// version/chart type: the datum is spread onto the entry, or nested under
// `payload`. A drill-down must work with either and never throw otherwise.
describe('Recharts click-entry accessors', () => {
  it('reads a field spread onto the entry (the shape Recharts 3.8 sends for bars)', () => {
    const entry = { date: '2026-12-22', count: 392, payload: { date: '2026-12-22', count: 392 } };
    expect(clickedEntryString(entry, 'date')).toBe('2026-12-22');
    expect(clickedEntryNumber(entry, 'count')).toBe(392);
  });

  it('falls back to the nested payload when the field is not spread', () => {
    const entry = { value: 392, payload: { date: '2026-12-22', hour: 8 } };
    expect(clickedEntryString(entry, 'date')).toBe('2026-12-22');
    expect(clickedEntryNumber(entry, 'hour')).toBe(8);
  });

  it('returns null instead of throwing for missing, null, or malformed input', () => {
    for (const bad of [null, undefined, 42, 'x', [], {}]) {
      expect(clickedEntryString(bad, 'date')).toBeNull();
      expect(clickedEntryNumber(bad, 'hour')).toBeNull();
    }
    expect(clickedEntryString({ payload: null }, 'date')).toBeNull();
    expect(clickedEntryString({ payload: 'not-an-object' }, 'date')).toBeNull();
  });

  it('refuses values of the wrong type rather than coercing them', () => {
    expect(clickedEntryString({ date: 20261222 }, 'date')).toBeNull();
    expect(clickedEntryNumber({ hour: '8' }, 'hour')).toBeNull();
    expect(clickedEntryNumber({ hour: Number.NaN }, 'hour')).toBeNull();
    expect(clickedEntryNumber({ hour: Number.POSITIVE_INFINITY }, 'hour')).toBeNull();
  });
});
