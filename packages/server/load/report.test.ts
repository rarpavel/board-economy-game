import { describe, expect, it } from 'vitest';
import {
  capacity,
  histogramQuantile,
  judgeStep,
  markdownReport,
  parsePrometheus,
  percentile,
  type StepInput,
} from './report.ts';

const hist = (name: string, counts: Record<string, number>): string =>
  Object.entries(counts)
    .map(([le, n]) => `${name}_bucket{le="${le}"} ${n}`)
    .join('\n');

describe('parsePrometheus', () => {
  it('reads series, skips comments and keeps +Inf', () => {
    const s = parsePrometheus(
      '# HELP x y\n# TYPE x gauge\nmatches_active 3\nrooms_active{phase="playing"} 2\nweird +Inf\nbad NaNx\n',
    );
    expect(s.get('matches_active')).toBe(3);
    expect(s.get('rooms_active{phase="playing"}')).toBe(2);
    expect(s.get('weird')).toBe(Infinity);
    expect(s.has('bad')).toBe(false);
  });
});

describe('histogramQuantile', () => {
  const before = parsePrometheus(hist('h', { '0.01': 10, '0.1': 10, '+Inf': 10 }));
  const after = parsePrometheus(hist('h', { '0.01': 60, '0.1': 110, '+Inf': 110 }));

  it('uses only the change between scrapes and interpolates inside the bucket', () => {
    // Delta: 50 in ≤0.01, 50 in (0.01, 0.1].
    expect(histogramQuantile(before, after, 'h', 0.5)).toBeCloseTo(0.01);
    expect(histogramQuantile(before, after, 'h', 0.75)).toBeCloseTo(0.055);
  });

  it('answers null when nothing was observed and the lower bound for +Inf', () => {
    expect(histogramQuantile(after, after, 'h', 0.95)).toBeNull();
    const tail = parsePrometheus(hist('h', { '0.01': 60, '0.1': 110, '+Inf': 210 }));
    expect(histogramQuantile(after, tail, 'h', 0.99)).toBe(0.1);
  });
});

describe('percentile', () => {
  it('is nearest-rank and null on empty', () => {
    expect(percentile([], 95)).toBeNull();
    expect(percentile([5, 1, 3, 2, 4], 50)).toBe(3);
    expect(percentile([5, 1, 3, 2, 4], 100)).toBe(5);
  });
});

const step = (over: Partial<StepInput> = {}): StepInput => ({
  matches: 25,
  sockets: 100,
  seconds: 100,
  clientLatencyMs: [10, 20, 30],
  rejects: new Map([['NOT_YOUR_TURN', 4]]),
  droppedSockets: 0,
  startFailures: 0,
  peak: new Map(),
  requireServer: true,
  before: parsePrometheus(
    `${hist('action_latency_seconds', { '0.005': 0, '0.05': 0, '+Inf': 0 })}\nprocess_cpu_seconds_total 10`,
  ),
  after: parsePrometheus(
    `${hist('action_latency_seconds', { '0.005': 90, '0.05': 100, '+Inf': 100 })}\n` +
      'process_cpu_seconds_total 40\nprocess_resident_memory_bytes 200\nnodejs_eventloop_lag_p99_seconds 0.01\n' +
      'journal_oldest_unwritten_seconds 0.5\nstorage_paused_matches 0',
  ),
  vmMemoryBytes: 1000,
  ...over,
});

describe('judgeStep', () => {
  it('passes a healthy step; game rejects do not count', () => {
    const r = judgeStep(step());
    expect(r.failures).toEqual([]);
    expect(r.pass).toBe(true);
    expect(r.cpuShare).toBeCloseTo(0.3);
    expect(r.memoryShare).toBeCloseTo(0.2);
    expect(r.server.p95).toBeLessThan(100);
  });

  it('fails on every criterion it checks', () => {
    const r = judgeStep(
      step({
        clientLatencyMs: [],
        rejects: new Map([
          ['RATE_LIMITED', 1],
          ['INTERNAL_ERROR', 2],
        ]),
        droppedSockets: 1,
        after: parsePrometheus(
          `${hist('action_latency_seconds', { '0.005': 0, '0.5': 100, '+Inf': 100 })}\n` +
            'process_cpu_seconds_total 100\nprocess_resident_memory_bytes 900\n' +
            'nodejs_eventloop_lag_p99_seconds 0.2\njournal_oldest_unwritten_seconds 5\nstorage_paused_matches 1',
        ),
      }),
    );
    expect(r.pass).toBe(false);
    const text = r.failures.join('\n');
    for (const what of [
      'server p95',
      'server p99',
      'event-loop lag',
      'oldest unwritten',
      'CPU %',
      'memory %',
      'storage paused',
      'non-game rejects 3',
      'dropped sockets 1',
      'no actions',
    ])
      expect(text).toContain(what);
  });
});

describe('judgeStep over the whole step', () => {
  it('a spike seen while sampling fails the step even when the end looks fine', () => {
    const r = judgeStep(
      step({
        peak: new Map([
          ['journal_oldest_unwritten_seconds', 3],
          ['storage_paused_matches', 1],
          ['nodejs_eventloop_lag_p99_seconds', 0.08],
        ]),
      }),
    );
    expect(r.failures.join('\n')).toMatch(/oldest unwritten[\s\S]*storage paused/);
    expect(r.eventLoopLagP99Ms).toBe(80);
  });

  it('staging: an unmeasured server metric fails; the smoke judges what it has', () => {
    const blind = { before: new Map(), after: new Map(), vmMemoryBytes: null };
    expect(judgeStep(step({ ...blind })).failures.join()).toContain(
      'not measured: server latency, event-loop lag, oldest unwritten, CPU, memory',
    );
    expect(judgeStep(step({ ...blind, requireServer: false })).pass).toBe(true);
  });

  it('matches that never started fail the step under their own name', () => {
    expect(judgeStep(step({ startFailures: 2 })).failures).toEqual(['matches not started 2']);
  });
});

describe('capacity', () => {
  it('is the largest passing step before the first failure × 0.7', () => {
    const ok = (m: number) => judgeStep(step({ matches: m }));
    const bad = judgeStep(step({ matches: 400, droppedSockets: 1 }));
    expect(capacity([ok(25), ok(50), ok(100), bad, ok(800)])).toBe(70);
    expect(capacity([bad])).toBeNull();
    expect(markdownReport('t', [ok(25), bad])).toContain(
      'Capacity (largest passing step × 0.7): 17 matches',
    );
  });
});
