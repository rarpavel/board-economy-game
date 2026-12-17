import { describe, expect, it } from 'vitest';
import {
  judgeWeek,
  lastFullWeeks,
  markdownWeeks,
  passingStreak,
  slowAlerts,
  type RowId,
  type UptimeBucket,
  type WeekInput,
} from './slo.ts';

function must<T>(v: T | undefined): T {
  if (v === undefined) throw new Error('missing');
  return v;
}

const MIN = 60_000;
const WEEK = must(lastFullWeeks(Date.parse('2027-03-03T12:00:00Z'), 1)[0]);

/** A week of 1-min checks; `downMin` failed minutes starting at `downAt`. */
function uptime(downMin = 0, downAt = WEEK.start + 1000 * MIN): UptimeBucket[] {
  const out: UptimeBucket[] = [];
  for (let at = WEEK.start; at < WEEK.end; at += MIN) {
    out.push({ at, ms: MIN, checks: 1, failed: at >= downAt && at < downAt + downMin * MIN });
  }
  return out;
}

const healthy = (over: Partial<WeekInput> = {}): WeekInput => ({
  week: WEEK,
  finished: { normal: 950, noHumans: 45, abandoned: 5 },
  actionP95S: 0.04,
  p95Series: [],
  uptime: uptime(),
  planned: [],
  clientCrashes: 10,
  ...over,
});

const row = (w: WeekInput, id: RowId) => must(judgeWeek(w).rows.find((r) => r.id === id));

describe('weeks (Europe/Kyiv, Monday–Sunday)', () => {
  it('the last full weeks end at the Monday 00:00 Kyiv before now, across DST', () => {
    // Thursday 1 April 2027: the current week began on 29.03, so the last two full ones are 15.03 and 22.03.
    const [a0, b0] = lastFullWeeks(Date.parse('2027-04-01T10:00:00Z'), 2);
    const a = must(a0);
    const b = must(b0);
    expect(a.label).toBe('2027-03-15');
    expect(new Date(a.start).toISOString()).toBe('2027-03-14T22:00:00.000Z'); // UTC+2
    expect(b.label).toBe('2027-03-22');
    expect(a.end).toBe(b.start);
    // Summer time starts on 28.03: that week ends at 00:00 UTC+3 and is one hour shorter.
    expect(new Date(b.end).toISOString()).toBe('2027-03-28T21:00:00.000Z');
    expect(b.end - b.start).toBe(7 * 24 * 60 * MIN - 60 * MIN);
  });
});

describe('lost matches', () => {
  it('≤ 0.5% passes, just above fails (≥ 200 matches)', () => {
    expect(row(healthy(), 'lost').pass).toBe(true); // 5 / 1000 = 0.50%
    expect(
      row(healthy({ finished: { normal: 950, noHumans: 44, abandoned: 6 } }), 'lost').pass,
    ).toBe(false);
    expect(
      row(healthy({ finished: { normal: 951, noHumans: 45, abandoned: 4 } }), 'lost').pass,
    ).toBe(true);
  });

  it('a small week allows at most 1 lost match', () => {
    expect(row(healthy({ finished: { normal: 49, noHumans: 0, abandoned: 1 } }), 'lost').pass).toBe(
      true,
    );
    expect(row(healthy({ finished: { normal: 48, noHumans: 0, abandoned: 2 } }), 'lost').pass).toBe(
      false,
    );
  });
});

describe('availability', () => {
  // A full week is 10 080 min; 99.5% leaves 50.4 min.
  it('50 min down passes, 51 fails', () => {
    expect(row(healthy({ uptime: uptime(50) }), 'uptime').pass).toBe(true);
    expect(row(healthy({ uptime: uptime(51) }), 'uptime').pass).toBe(false);
  });

  it('failed checks inside a planned drain deploy are not downtime', () => {
    const at = WEEK.start + 2000 * MIN;
    const w = healthy({ uptime: uptime(60, at), planned: [{ from: at, to: at + 60 * MIN }] });
    expect(row(w, 'uptime').pass).toBe(true);
    expect(row(w, 'uptime').value).toContain('0 min down');
  });
});

describe('action latency', () => {
  it('p95 at 100 ms passes, 101 fails', () => {
    expect(row(healthy({ actionP95S: 0.1 }), 'latency').pass).toBe(true);
    expect(row(healthy({ actionP95S: 0.101 }), 'latency').pass).toBe(false);
  });

  it('the «Slow actions» alert counts runs of 10 min above 250 ms; two runs fail the row', () => {
    const run = (n: number) => Array<number>(n).fill(0.3);
    expect(slowAlerts([...run(9), 0.1, ...run(9)])).toBe(0);
    expect(slowAlerts([...run(25), null, ...run(10)])).toBe(2);
    expect(row(healthy({ p95Series: run(12) }), 'latency').pass).toBe(true);
    expect(row(healthy({ p95Series: [...run(10), 0.1, ...run(10)] }), 'latency').pass).toBe(false);
  });
});

describe('client crashes', () => {
  it('1 per 100 matches passes, more fails, unmeasured is no data', () => {
    expect(row(healthy({ clientCrashes: 10 }), 'crashes').pass).toBe(true);
    expect(row(healthy({ clientCrashes: 11 }), 'crashes').pass).toBe(false);
    expect(row(healthy({ clientCrashes: null }), 'crashes').pass).toBeNull();
  });
});

describe('week and streak', () => {
  it('an empty week has no data in any row and is not met', () => {
    const r = judgeWeek(
      healthy({
        finished: { normal: 0, noHumans: 0, abandoned: 0 },
        actionP95S: null,
        uptime: [],
      }),
    );
    expect(r.rows.map((x) => x.pass)).toEqual([null, null, null, null]);
    expect(r.pass).toBe(false);
  });

  it('2 weeks in a row = the last two weeks pass every row', () => {
    const ok = judgeWeek(healthy());
    const bad = judgeWeek(healthy({ actionP95S: 0.2 }));
    expect(ok.pass).toBe(true);
    expect(passingStreak([bad, ok, ok])).toBe(2);
    expect(passingStreak([ok, bad])).toBe(0);
    const md = markdownWeeks([bad, ok]);
    expect(md).toContain('| Action latency | p95 200 ms');
    expect(md).toContain('Weeks in a row met: 1');
  });
});
