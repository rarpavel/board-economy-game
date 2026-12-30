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
const data = (rows: readonly Row[], over: Partial<ReleaseData> = {}): ReleaseData => ({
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
  ...over,
});

it('names the time, the slot, the matches and the match ends of the longest pauses, longest first', () => {
  const lines = lagLines(data([row(5, 0, 12, null), row(10, 3, 86.04, 20), row(15, 3, 30, 60)]));
  expect(lines).toContain(
    '2 of 5 samples over 50 ms, 2 of them in the soak, the only part whose lag is judged. The highest:',
  );
  expect(lines.filter((l) => /^\| \d/.test(l)).slice(0, 2)).toEqual([
    '| 10 | soak | 0 | 86.0 | 20 | 10 | 3 |',
    '| 15 | soak | 1 | 60 | 10 | 20 | 0 |',
  ]);
});

it('marks the pauses the soak is not judged by', () => {
  const at = (t: number) => ({ at: t, doneAt: t, code: 0, output: '' });
  const lines = lagLines(
    data(
      [row(300, 0, 90, null), row(600, 0, 80, null), row(900, 0, 70, null), row(1500, 0, 60, null)],
      {
        args: { ...data([]).args, seconds: 1000 },
        deploy: { ...at(300), probes: 0, probesFailed: 0 },
        restart: at(600),
      },
    ),
  );
  expect(lines.filter((l) => /^\| \d/.test(l)).map((l) => l.split(' | ')[1])).toEqual([
    'deploy',
    'restart',
    'soak',
    'wind-down',
  ]);
  expect(lines[2]).toContain('4 of 4 samples over 50 ms, 1 of them in the soak');
});

it('says nothing when the lag was never read', () => {
  expect(lagLines(data([row(5, 0, null, null)]))).toEqual([]);
});
