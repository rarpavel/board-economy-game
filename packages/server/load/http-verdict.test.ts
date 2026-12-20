/** Spec #127 decision 4: HTTP p95 ≤ 300 ms and no error answers are part of a release step's verdict. */
import { describe, expect, it } from 'vitest';
import { judgeHttp, judgeStep } from './report.ts';

const base = judgeStep({
  matches: 5,
  sockets: 20,
  seconds: 60,
  clientLatencyMs: [10, 20, 30],
  rejects: new Map(),
  droppedSockets: 0,
  startFailures: 0,
  before: new Map(),
  after: new Map(),
  peak: new Map(),
  vmMemoryBytes: null,
  requireServer: false,
});

describe('judgeHttp', () => {
  it('passes within the limits and keeps the step failures', () => {
    expect(base.pass).toBe(true);
    expect(judgeHttp(base, 120, 0).pass).toBe(true);
    const failed = judgeHttp({ ...base, failures: ['dropped sockets 1'], pass: false }, 120, 0);
    expect(failed.failures).toEqual(['dropped sockets 1']);
  });

  it('fails on a slow p95, an error answer or no HTTP at all', () => {
    expect(judgeHttp(base, 301, 0).failures).toEqual(['HTTP p95 ms 301.0 > 300']);
    expect(judgeHttp(base, 100, 2).failures).toEqual(['HTTP errors 2']);
    expect(judgeHttp(base, null, 0).failures).toEqual(['not measured: HTTP']);
  });
});
