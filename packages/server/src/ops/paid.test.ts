/** З891: the costs of what is really paid for, and the 50/80/100% alerts. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  markdown,
  meterBody,
  meterTitle,
  paidReport,
  parseCosts,
  reachedLevels,
  toldLevels,
  type Costs,
} from './paid.ts';

const costs = (over: Partial<Costs> = {}): Costs => ({
  currency: 'EUR',
  monthlyBudget: 10,
  fixed: [{ name: 'VPS', monthly: 4 }],
  backupStorage: { freeGb: 10, perGbMonth: 0.02 },
  ...over,
});
const total = (c: Costs, bytes = 0) => {
  const m = paidReport(c, bytes).meters.find((x) => x.key === 'total');
  if (m === undefined) throw new Error('no total');
  return m;
};

describe('ops/costs.json', () => {
  it('is readable, and a broken file is an error', () => {
    const file = new URL('../../../../ops/costs.json', import.meta.url);
    expect(parseCosts(JSON.parse(readFileSync(file, 'utf8'))).fixed.length).toBeGreaterThan(0);
    expect(() => parseCosts({ ...costs(), monthlyBudget: 0 })).toThrow();
    expect(() => parseCosts({ ...costs(), fixed: [{ name: 'VPS' }] })).toThrow();
    expect(() => parseCosts({})).toThrow();
  });
});

describe('the monthly total', () => {
  it.each([
    [4.99, []],
    [5, [50]],
    [8, [50, 80]],
    [10, [50, 80, 100]],
    [25, [50, 80, 100]],
  ])('%d of 10 reaches %j', (monthly, levels) => {
    expect(reachedLevels(total(costs({ fixed: [{ name: 'VPS', monthly }] })))).toEqual(levels);
  });

  it('is not a hair under the level it reaches exactly', () => {
    const fixed = [{ name: 'VPS', monthly: 7.6 }, { name: 'Domain', monthly: 1.2 }]; // prettier-ignore
    expect(reachedLevels(total(costs({ monthlyBudget: 11, fixed })))).toEqual([50, 80]);
  });

  it('adds the storage above the free allowance, rounded up to whole GB', () => {
    expect(total(costs(), 9.9e9).used).toBe(4);
    expect(total(costs(), 11.2e9).used).toBeCloseTo(4.04);
  });

  it('says what is not watched instead of looking fine', () => {
    const r = paidReport(
      costs({ monthlyBudget: null, fixed: [{ name: 'VPS', monthly: null }] }),
      0,
    );
    expect(r.meters.map((m) => m.key)).toEqual(['backup-storage']);
    expect(r.missing).toHaveLength(2);
    expect(markdown(r, 'EUR')).toContain('the monthly budget is not set');
  });
});

describe('the issue of a meter', () => {
  it('remembers the levels it told about, and forgets one that was left', () => {
    const storage = (bytes: number) => {
      const m = paidReport(costs(), bytes).meters.find((x) => x.key === 'backup-storage');
      if (m === undefined) throw new Error('no storage');
      return m;
    };
    expect(toldLevels(null)).toEqual([]);
    expect(toldLevels(meterBody(storage(8.1e9)))).toEqual([50, 80]);
    // Just under the level: still told, so the next day at 80% is not news.
    expect(toldLevels(meterBody(storage(7.9e9), [50, 80]))).toEqual([50, 80]);
    expect(toldLevels(meterBody(storage(7.5e9), [50, 80]))).toEqual([50]);
    expect(toldLevels(meterBody(storage(1e9), [50, 80]))).toEqual([]);
    expect(meterTitle(storage(8.1e9))).toBe('Backup storage: 81% of the free space');
  });
});
