import { expect, it } from 'vitest';
import { lagLines, type ReleaseData, type Row } from './release.ts';

const row = (t: number, finished: number, lag: number | null, other: number | null): Row => ({
  t,
  live: 30,
  started: 30,
  finished,
  startFailures: 0,
  stalled: 0,
  dropped: 0,
  rejoined: 0,
  lostSeats: 0,
  nonGameRejects: 0,
  latency: 0,
  http: 0,
  httpErrors: 0,
  generatorCpu: 0,
  slots: [
    { up: lag !== null, matches: 20, lagMs: lag, rssBytes: null },
    { up: other !== null, matches: 10, lagMs: other, rssBytes: null },
  ],
});
const data = (rows: readonly Row[]): ReleaseData => ({
  args: {
    matches: 30,
    seconds: 15,
    thinkMs: [1, 2],
    limitMin: 20,
    spike: null,
    deploy: null,
    restart: null,
    vmMemoryBytes: 1,
  },
  rows,
  latencyMs: [],
  httpMs: [],
  rejoinMs: [],
  deploy: null,
  restart: null,
  networkMs: null,
  stackGone: false,
});

it('names the time, the slot, the matches and the match ends of the longest pauses, longest first', () => {
  const lines = lagLines(data([row(5, 0, 12, null), row(10, 3, 86.04, 20), row(15, 3, 30, 60)]));
  expect(lines).toContain('2 of 5 samples over 50 ms. The highest:');
  expect(lines.filter((l) => /^\| \d/.test(l)).slice(0, 2)).toEqual([
    '| 10 | 0 | 86.0 | 20 | 10 | 3 |',
    '| 15 | 1 | 60 | 10 | 20 | 0 |',
  ]);
});

it('says nothing when the lag was never read', () => {
  expect(lagLines(data([row(5, 0, null, null)]))).toEqual([]);
});
