/** #111 decision 7: local day and ISO week keys (D184). */
import { describe, expect, it } from 'vitest';
import { dayKey, weekKey } from './time.ts';

describe('time keys (#111)', () => {
  it('the local day depends on the account time zone', () => {
    const t = new Date('2026-12-17T23:30:00Z');
    expect(dayKey(t, 'Europe/Kyiv')).toBe('2026-12-18');
    expect(dayKey(t, 'America/New_York')).toBe('2026-12-17');
    expect(dayKey(t, null)).toBe('2026-12-17');
    expect(dayKey(t, 'Not/AZone')).toBe('2026-12-17');
  });
  it('ISO weeks start on Monday and use the Thursday rule at year ends', () => {
    expect(weekKey(new Date('2026-12-31T12:00:00Z'), 'UTC')).toBe('2026-W53');
    expect(weekKey(new Date('2027-01-03T12:00:00Z'), 'UTC')).toBe('2026-W53');
    expect(weekKey(new Date('2027-01-04T00:30:00Z'), 'UTC')).toBe('2027-W01');
    expect(weekKey(new Date('2021-01-03T12:00:00Z'), 'UTC')).toBe('2020-W53');
    expect(weekKey(new Date('2025-12-29T10:00:00Z'), 'UTC')).toBe('2026-W01');
    // Sunday 23:30 UTC is already Monday in Kyiv.
    expect(weekKey(new Date('2026-12-20T23:30:00Z'), 'UTC')).toBe('2026-W51');
    expect(weekKey(new Date('2026-12-20T23:30:00Z'), 'Europe/Kyiv')).toBe('2026-W52');
  });
});
