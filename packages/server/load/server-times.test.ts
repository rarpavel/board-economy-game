/** #127: the 300 ms limit reads the time on the server (Pasha, 29.12); the time with the network stands next to it. */
import { describe, expect, it, vi } from 'vitest';
import { httpLines, judgeRelease, type ReleaseData, type Row, type TimedCall } from './release.ts';
import { markdownReport, type StepResult } from './report.ts';
import { missingTimes, parseAccessLog, serverTimes } from './server-times.ts';

const line = (uri: string, duration: number): string =>
  `web-1  | ${JSON.stringify({ logger: 'http.log.access.log0', request: { method: 'GET', uri }, duration, status: 200 })}`;

describe('access log', () => {
  it('gives the duration of each call by its id and skips every other line', () => {
    const times = parseAccessLog(
      [
        line('/<token>/api/config?load=00ff12', 0.007),
        line('/<token>/matchmake/joinById/x', 3),
        'web-1  | {"level":"info","msg":"cut off',
        'server-a-1  | listening',
        line('/<token>/api/friends?load=ab', 0.12),
        '',
      ].join('\n'),
    );
    expect([...times]).toEqual([
      ['00ff12', 7],
      ['ab', 120],
    ]);
  });

  it('no command: undefined; a command that fails: nothing measured', async () => {
    expect(await serverTimes('')).toBeUndefined();
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await serverTimes('echo secret-host >&2; exit 3', 0)).toEqual(new Map());
    // Three tries, and the command (it names the VPS) stays out of the public job log.
    expect(said.mock.calls).toEqual(Array(3).fill(['no access log: exit code 3']));
    said.mockRestore();
  });

  it('one call in a hundred may miss, a call without an answer does not count', () => {
    const calls = Array.from({ length: 100 }, (_, i) => ({
      status: 200,
      serverMs: i === 0 ? null : 5,
    }));
    expect(missingTimes([...calls, { status: 0, serverMs: null }])).toBeNull();
    expect(missingTimes(calls.map((c, i) => (i < 2 ? { ...c, serverMs: null } : c)))).toBe(
      'HTTP on the server not measured for 2 of 100 calls',
    );
  });
});

function data(httpCalls: TimedCall[], over: Partial<ReleaseData> = {}): ReleaseData {
  const rows: Row[] = [];
  for (let t = 0; t <= 600; t += 5)
    rows.push({
      t,
      live: 10,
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
    });
  return {
    args: {
      matches: 10,
      seconds: 600,
      thinkMs: [2000, 8000],
      limitMin: 20,
      spike: null,
      deploy: null,
      restart: null,
      vmMemoryBytes: 2 ** 30,
    },
    rows,
    latencyMs: Array<number>(600).fill(20),
    httpMs: httpCalls.map((c) => c.ms),
    httpCalls,
    httpOnServer: true,
    rejoinMs: [],
    deploy: null,
    restart: null,
    networkMs: 100,
    stackGone: false,
    ...over,
  };
}
const calls = (ms: number, serverMs: number | null): TimedCall[] =>
  Array.from({ length: 100 }, (_, i) => ({
    t: i,
    method: 'GET',
    path: '/api/config',
    ms,
    status: 200,
    serverMs,
  }));
const soak = (d: ReleaseData) => judgeRelease(d).find((p) => p.name === 'soak');

describe('the 300 ms limit', () => {
  it('a slow network does not fail the soak, and is still shown', () => {
    const s = soak(data(calls(399, 7)));
    expect(s?.pass).toBe(true);
    expect(s?.numbers).toMatchObject({ httpP95Ms: 7, httpWithNetworkP95Ms: 399 });
  });

  it('a slow server does', () => {
    expect(soak(data(calls(500, 301)))?.failures).toEqual(['HTTP p95 ms 301.0 > 300']);
  });

  it('an access log without the calls does not pass for a fast server', () => {
    expect(soak(data(calls(50, null)))?.failures).toEqual([
      'HTTP on the server not measured for 100 of 100 calls',
    ]);
  });

  it('a deploy is judged the same way', () => {
    const deploy = { at: 0, doneAt: 5, code: 0, output: '', probes: 1, probesFailed: 0 };
    const of = (serverMs: number) => {
      const d = data(calls(900, serverMs), { deploy });
      return judgeRelease({ ...d, args: { ...d.args, deploy: { at: 0, cmd: 'roll' } } }).find(
        (p) => p.name === 'deploy',
      )?.failures;
    };
    expect(of(20)?.some((f) => f.startsWith('HTTP'))).toBe(false);
    expect(of(400)).toContain('HTTP p95 ms 400.0 > 300');
  });

  it('the report has both times', () => {
    expect(httpLines(data(calls(399, 7)))).toContain(
      '| GET /api/config, outside the events | 100 | 399 | 399 | 399 | 0 | 7 | 7 |',
    );
    const step = {
      matches: 25,
      server: {},
      client: {},
      failures: [],
      http: { serverP95Ms: 7, withNetworkP95Ms: 399 },
    } as unknown as StepResult;
    // Only the HTTP table is read here; the other columns have tests of their own.
    const full = {
      ...step,
      server: { p50: 1, p95: 1, p99: 1 },
      client: { p50: 1, p95: 1, p99: 1 },
    };
    const nulls = {
      journalWriteP95Ms: null,
      eventLoopLagP99Ms: null,
      journalOldestUnwrittenS: null,
      cpuShare: null,
      memoryShare: null,
    };
    expect(markdownReport('x', [{ ...full, ...nulls }])).toContain('| 25 | 7 | 399 |');
  });
});
