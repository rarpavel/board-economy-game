/** З892: the server and the domain are agreed; nothing may be spent above them. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  meterBody,
  meterTitle,
  newLevels,
  paidReport,
  parseCosts,
  reachedLevels,
  type Costs,
} from './paid.ts';

const file = new URL('../../../../ops/costs.json', import.meta.url);
const real = parseCosts(JSON.parse(readFileSync(file, 'utf8')));
const levels = (costs: Costs, bytes: number): Record<string, number[]> =>
  Object.fromEntries(paidReport(costs, bytes).meters.map((m) => [m.key, reachedLevels(m)]));

describe('a budget of nothing above the agreed things', () => {
  it('is quiet about what is agreed and has nothing left to warn about', () => {
    expect(levels(real, 3e7)).toEqual({ total: [], 'backup-storage': [] });
    expect(paidReport(real, 3e7).missing).toEqual([]);
  });

  it('warns while the free storage fills up, and in full at the first paid GB', () => {
    expect(levels(real, 8e9)).toEqual({ total: [], 'backup-storage': [50, 80] });
    expect(levels(real, 10.1e9)).toEqual({
      total: [50, 80, 100],
      'backup-storage': [50, 80, 100],
    });
  });

  it('warns about a new paid thing until it is agreed', () => {
    const added = (agreed: boolean): Costs => ({
      ...real,
      fixed: [...real.fixed, { name: 'New service', monthly: 1, agreed }],
    });
    const [total] = paidReport(added(false), 0).meters;
    expect(total && meterTitle(total)).toBe('Extra monthly costs: 100% of the budget');
    expect(levels(added(true), 0)['total']).toEqual([]);
  });

  it('tells every further cost, not only the first one', () => {
    const total = (monthly: number) => {
      const m = paidReport({ ...real, fixed: [{ name: 'New service', monthly }] }, 0).meters[0];
      if (m === undefined) throw new Error('no total');
      return m;
    };
    const told = meterBody(total(1), [50, 80, 100]);
    expect(newLevels(total(1), told)).toEqual([]);
    expect(newLevels(total(51), told)).toEqual([100]);
    expect(newLevels(total(0.5), told)).toEqual([]);
  });

  it('does not take a new thing without a price', () => {
    const fixed = [{ name: 'New service', monthly: null }];
    expect(() => parseCosts({ ...real, fixed })).toThrow();
  });

  it('may be more than nothing, and must be an amount', () => {
    const some = { ...real, extraBudget: 2, fixed: [{ name: 'New service', monthly: 1 }] };
    expect(levels(parseCosts(some), 0)['total']).toEqual([50]);
    expect(() => parseCosts({ ...real, extraBudget: -1 })).toThrow();
  });
});
