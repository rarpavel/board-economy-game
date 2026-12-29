/** #127: after the soak the matches end on their own time; that tail is not judged as load, but its failures count. */
import { expect, it } from 'vitest';
import { httpLines, judgeRelease, type ReleaseData, type Row, type TimedCall } from './release.ts';

const SOAK_S = 600;

function data(over: (t: number) => Partial<Row>, httpCalls: TimedCall[]): ReleaseData {
  const rows: Row[] = [];
  for (let t = 0; t <= 900; t += 5)
    rows.push({
      t,
      live: t <= SOAK_S ? 10 : 2,
      started: 10,
      finished: 0,
      startFailures: 0,
      stalled: 0,
      dropped: 0,
      rejoined: 0,
      lostSeats: 0,
      nonGameRejects: 0,
      latency: t,
      http: 0,
      httpErrors: 0,
      generatorCpu: 0.1,
      slots: [{ up: true, matches: 10, lagMs: 12, rssBytes: 200 * 2 ** 20 }],
      ...over(t),
    });
  return {
    args: {
      matches: 10,
      seconds: SOAK_S,
      thinkMs: [2000, 8000],
      limitMin: 20,
      spike: null,
      deploy: null,
      restart: null,
      vmMemoryBytes: 2 ** 30,
    },
    rows,
    // 600 answers under load, then 300 in the tail.
    latencyMs: [...Array<number>(600).fill(200), ...Array<number>(300).fill(10)],
    httpMs: httpCalls.map((c) => c.ms),
    httpCalls,
    rejoinMs: [],
    deploy: null,
    restart: null,
    networkMs: 5,
    stackGone: false,
  };
}

const call = (t: number, ms: number): TimedCall => ({
  t,
  method: 'GET',
  path: '/api/me',
  ms,
  status: 200,
});
/** 100 slower calls of the soak, 5000 fast ones of the tail. */
const calls = [
  ...Array.from({ length: 100 }, (_, i) => call(i, 400)),
  ...Array.from({ length: 5000 }, () => call(700, 20)),
];
const soak = (d: ReleaseData) => judgeRelease(d).find((p) => p.name === 'soak');

it('the light tail does not flatter the numbers of the soak', () => {
  const s = soak(data(() => ({}), calls));
  expect(s?.numbers).toMatchObject({
    seconds: 600,
    windDownS: 300,
    clientP95Ms: 200,
    httpP95Ms: 400,
  });
  expect(s?.failures).toEqual(['HTTP p95 ms 400.0 > 300']);
});

it('a drop or an HTTP error in the tail still fails the run', () => {
  const s = soak(data((t) => ({ dropped: t > 700 ? 1 : 0, httpErrors: t > 800 ? 2 : 0 }), []));
  expect(s?.failures).toEqual(['dropped sockets outside the restart 1', 'HTTP errors 2']);
});

it('the report shows the calls of the tail on a line of their own', () => {
  const lines = httpLines(data(() => ({}), calls));
  expect(lines).toContainEqual(expect.stringMatching(/^\| soak outside the events \| 100 \|/));
  expect(lines).toContainEqual(expect.stringMatching(/^\| wind-down, after the soak \| 5000 \|/));
});

it('a match that plays on past its time limit fails the run, one cut off by a short wind-down does not', () => {
  const d = { ...data(() => ({}), []), leftInPlay: 1 };
  expect(soak({ ...d, args: { ...d.args, windDownS: 1440 } })?.failures).toEqual([
    'matches still in play after their time limit 1',
  ]);
  expect(soak({ ...d, args: { ...d.args, windDownS: 5 } })?.pass).toBe(true);
});
