/** #128: the error budget from the minute samples of `rollisle-slo` on the VPS. */
import { describe, expect, it } from 'vitest';
import { countersCover, coversWeek, p95, parseSamples, weekFromSamples } from './slo-vps.ts';
import { judgeWeek, lastFullWeeks, type Week } from './slo.ts';

const WEEK = lastFullWeeks(Date.parse('2027-03-03T12:00:00Z'), 1)[0] as Week;
const START = WEEK.start / 1000;
const MINUTES = (WEEK.end - WEEK.start) / 60_000;

const up = (minute: number, ok = 1): string => `up\t${START + minute * 60 + 1}\t${ok}`;
/** `fast` actions under 50 ms, `slow` ones between 250 and 500 ms, both since the container started. */
const srv = (minute: number, id: string, normal: number, lost: number, fast: number, slow = 0) =>
  `srv\t${START + minute * 60 + 1}\t${id}\t${normal}\t0\t${lost}\t0.05=${fast},0.25=${fast},0.5=${fast + slow},+Inf=${fast + slow}`;
/** Every minute of the week answered and an idle slot read, without the minutes in `skip`. */
const allUp = (skip: (m: number) => boolean = () => false): string[] =>
  Array.from({ length: MINUTES }, (_, m) => m)
    .filter((m) => !skip(m))
    .flatMap((m) => [up(m), srv(m, 'idle', 0, 0, 0)]);

describe('p95 of cumulative buckets', () => {
  it('interpolates inside the bucket and has no value without observations', () => {
    expect(p95([[0.1, 0], [Infinity, 0]])).toBeNull(); // prettier-ignore
    expect(p95([[0.1, 90], [0.2, 100], [Infinity, 100]])).toBeCloseTo(0.15); // prettier-ignore
    expect(p95([[0.1, 0], [Infinity, 5]])).toBe(0.1); // prettier-ignore
  });
});

describe('a week from the samples', () => {
  it('adds up the increases of each container, a new one from 0, and forgets what came before', () => {
    const s = parseSamples(
      [
        ...allUp(),
        srv(0, 'a', 100, 7, 5000), // ran before the sampling began
        srv(1, 'a', 101, 7, 5010),
        srv(2, 'b', 1, 1, 4), // an update: the new slot
        srv(3, 'b', 3, 1, 10),
        srv(4, 'b', 1, 0, 2), // the same container after a crash: counters from 0
      ].join('\n'),
    );
    const w = weekFromSamples(s, WEEK);
    expect(w.finished).toEqual({ normal: 5, noHumans: 0, abandoned: 1 });
    expect(w.actionP95S).toBeLessThan(0.05);
    expect(w.uptime.every((b) => !b.failed && b.checks === 1)).toBe(true);
    expect(w.uptime).toHaveLength(MINUTES);
  });

  it('counts failed minutes and long gaps as down, not the jitter of the timer', () => {
    const gap = (m: number): boolean => m === 10 || (m >= 100 && m < 130);
    const lines = allUp(gap);
    lines[0] = up(0, 0);
    const w = weekFromSamples(parseSamples(lines.join('\n')), WEEK);
    expect(w.uptime.filter((b) => b.failed)).toHaveLength(31);
    expect(w.uptime.filter((b) => b.checks === 0)).toHaveLength(1);
  });

  it('sees the «Slow actions» alert in the 5-minute p95', () => {
    const lines = allUp();
    for (let m = 0; m <= 20; m++) lines.push(srv(m, 'a', 0, 0, 0, m * 10));
    const w = weekFromSamples(parseSamples(lines.join('\n')), WEEK);
    const row = judgeWeek({ week: WEEK, ...w, planned: [], clientCrashes: 0 }).rows[2];
    expect(row?.value).toContain('«Slow actions» ×1');
    expect(row?.pass).toBe(false);
  });

  it('does not judge matches and latency when a slot was not read for hours', () => {
    const judged = (lines: string[]): (boolean | null)[] => {
      const w = weekFromSamples(parseSamples(lines.join('\n')), WEEK);
      return judgeWeek({ week: WEEK, ...w, planned: [], clientCrashes: 0 }).rows.map((x) => x.pass);
    };
    const busy = (from: number): string[] =>
      Array.from({ length: MINUTES - from }, (_, i) => srv(from + i, 'a', i, 0, i));
    const miss = (n: number): string[] =>
      Array.from({ length: n }, (_, i) => `miss\t${START + i * 60 + 2}`);
    // An update a day: a few minutes are missed, nothing is lost.
    expect(judged([...allUp(), ...busy(0), ...miss(20)])).toEqual([true, true, true, true]);
    // One of the two slots does not answer for a day.
    expect(judged([...allUp(), ...busy(0), ...miss(1440)])).toEqual([null, true, null, null]);
    // A version without the metrics port until the last hour.
    const ups = allUp().filter((l) => l.startsWith('up'));
    expect(judged([...ups, ...busy(MINUTES - 60)])).toEqual([null, true, null, null]);
    expect(countersCover(parseSamples(ups.join('\n')), WEEK)).toBe(false);
  });

  it('does not judge a week that began before the sampling, and skips cut lines', () => {
    const s = parseSamples([up(60), srv(60, 'a', 1, 0, 1), srv(61, 'a', 9, 0, 9), 'srv\t12', ''].join('\n')); // prettier-ignore
    expect(s.slots).toHaveLength(2);
    expect(coversWeek(s, WEEK)).toBe(false);
    const r = judgeWeek({ week: WEEK, ...weekFromSamples(s, WEEK), planned: [], clientCrashes: 0 });
    expect(r.rows.map((x) => x.pass)).toEqual([null, null, null, null]);
    expect(coversWeek(parseSamples(''), WEEK)).toBe(false);
  });
});
