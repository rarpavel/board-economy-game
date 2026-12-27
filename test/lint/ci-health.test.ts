// The daily health check of the pull-request path (scripts/ci-health.mjs, .github/workflows/ci-health.yml): which
// annotations name a flaky test, and when a day of e2e-scripted runs is reported.
import { describe, expect, it } from 'vitest';
import { FLAKY_RUNS, SLOW_SHARD_MIN, flakyTests, judge, median } from '../../scripts/ci-health.mjs';

describe('ci health', () => {
  it('reads only the flaky-test annotations', () => {
    expect(
      flakyTests([
        { title: 'flaky test', message: ' [scripted] › e2e-scripted/a.e2e.ts:3:1 › a ' },
        { title: 'e2e-scripted 1/4', message: '1 flaky (passed on retry), see the job summary' },
        { title: 'flaky test', message: '' },
        { title: null, message: null },
      ]),
    ).toEqual(['[scripted] › e2e-scripted/a.e2e.ts:3:1 › a']);
  });

  it('takes the middle of the values', () => {
    expect(median([])).toBe(0);
    expect(median([9, 3, 4])).toBe(4);
    expect(median([3, 4, 9, 10])).toBe(6.5);
  });

  it('is quiet on a healthy day', () => {
    const v = judge([
      { run: 1, minutes: 4, flaky: ['t1'] },
      { run: 2, minutes: 9, flaky: [] },
      { run: 3, minutes: 3, flaky: [] },
    ]);
    expect(v.findings).toEqual([]);
    expect(v.runs).toBe(3);
    expect(v.slowestMin).toBe(9);
  });

  it(`names a test retried in ${FLAKY_RUNS} runs, once per run`, () => {
    const v = judge([
      { run: 1, minutes: 4, flaky: ['t1'] },
      { run: 1, minutes: 4, flaky: ['t1'] },
      { run: 2, minutes: 4, flaky: ['t1', 't2'] },
    ]);
    expect(v.findings).toEqual(['flaky in 2 runs: t1']);
  });

  it(`names shards slower than ${SLOW_SHARD_MIN} min`, () => {
    const v = judge([
      { run: 1, minutes: SLOW_SHARD_MIN + 3, flaky: [] },
      { run: 2, minutes: SLOW_SHARD_MIN + 1, flaky: [] },
    ]);
    expect(v.findings).toEqual([
      `e2e-scripted shards took ${(SLOW_SHARD_MIN + 2).toFixed(1)} min (median), over ${SLOW_SHARD_MIN} min`,
    ]);
  });
});
