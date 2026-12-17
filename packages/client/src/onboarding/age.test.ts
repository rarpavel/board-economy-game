import { describe, expect, it } from 'vitest';
import {
  AGE_RETRY_KEY,
  RETRY_MS,
  ageAllowed,
  blockedUntil,
  markBlocked,
  minorUntil,
  yearChoices,
} from './age.ts';

const memory = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};

describe('ageAllowed (D148)', () => {
  const today = new Date(2026, 11, 17); // 17 Dec 2026

  it('born this month 13 years ago: blocked until next month', () => {
    expect(ageAllowed({ year: 2013, month: 12 }, today)).toBe(false);
    expect(ageAllowed({ year: 2013, month: 12 }, new Date(2027, 0, 1))).toBe(true);
  });

  it('born the month before: allowed', () => {
    expect(ageAllowed({ year: 2013, month: 11 }, today)).toBe(true);
  });

  it('younger than 13: blocked; older: allowed', () => {
    expect(ageAllowed({ year: 2014, month: 1 }, today)).toBe(false);
    expect(ageAllowed({ year: 1990, month: 6 }, today)).toBe(true);
  });

  it('February and leap years count by month only', () => {
    const born = { year: 2012, month: 2 };
    expect(ageAllowed(born, new Date(2025, 1, 29 - 1))).toBe(false);
    expect(ageAllowed(born, new Date(2025, 2, 1))).toBe(true);
  });

  it('December → January boundary', () => {
    const born = { year: 2012, month: 12 };
    expect(ageAllowed(born, new Date(2025, 11, 31))).toBe(false);
    expect(ageAllowed(born, new Date(2026, 0, 1))).toBe(true);
  });
});

describe('minorUntil (decision 3)', () => {
  const today = new Date(2026, 11, 17);

  it('13–17: the first day of the month after the 18th birthday month', () => {
    expect(minorUntil({ year: 2010, month: 5 }, today)).toBe('2028-06-01');
    expect(minorUntil({ year: 2009, month: 12 }, today)).toBe('2028-01-01');
  });

  it('adults: null', () => {
    expect(minorUntil({ year: 2008, month: 11 }, today)).toBeNull();
    expect(minorUntil({ year: 1990, month: 1 }, today)).toBeNull();
  });

  it('turning 18 this month: still a minor until next month', () => {
    expect(minorUntil({ year: 2008, month: 12 }, today)).toBe('2027-01-01');
  });
});

describe('years list', () => {
  it('this year back 100, newest first', () => {
    const years = yearChoices(new Date(2026, 0, 1));
    expect(years[0]).toBe(2026);
    expect(years.at(-1)).toBe(1926);
    expect(years).toHaveLength(101);
  });
});

describe('retry mark (Р5-К5)', () => {
  it('blocks for 24 hours, then clears itself', () => {
    const s = memory();
    const until = markBlocked(s, 1000);
    expect(until).toBe(1000 + RETRY_MS);
    expect(blockedUntil(s, 2000)).toBe(until);
    expect(blockedUntil(s, until)).toBeNull();
    expect(s.data.has(AGE_RETRY_KEY)).toBe(false);
  });

  it('a broken mark is cleared', () => {
    const s = memory();
    s.setItem(AGE_RETRY_KEY, 'soon');
    expect(blockedUntil(s, 0)).toBeNull();
    expect(s.data.has(AGE_RETRY_KEY)).toBe(false);
  });
});
