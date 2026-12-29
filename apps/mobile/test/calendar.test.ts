import { describe, expect, it } from 'vitest';
import { monthOf, monthWeeks, shiftMonth } from '@/lib/calendar';

describe('calendar', () => {
  it('moves over the end of a year', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(monthOf('2026-12-29')).toBe('2026-12');
  });
  it('lays a month out from Monday', () => {
    const weeks = monthWeeks('2026-12'); // starts on a Tuesday
    expect(weeks[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
    expect(monthWeeks('2028-02').flat().filter(Boolean)).toHaveLength(29);
  });
});
