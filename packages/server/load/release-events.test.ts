/**
 * #127, after the 27.12 release run: what happens in the minutes after a deploy or a restart is that phase's, a
 * socket in a room whose match had not started is not a client that failed to come back, and the memory window
 * starts once the process is warm. The slow HTTP calls can be placed by time and path.
 */
import { describe, expect, it } from 'vitest';
import {
  dropLines,
  httpLines,
  judgeRelease,
  type ReleaseData,
  type Row,
  type SlotSample,
  type TimedCall,
} from './release.ts';

const slot = (matches: number, up = true, rssMb = 200): SlotSample => ({
  up,
  matches,
  lagMs: up ? 12 : null,
  rssBytes: up ? rssMb * 2 ** 20 : null,
});

function rows(seconds: number, at: (t: number) => Partial<Row>): Row[] {
  const out: Row[] = [];
  for (let t = 0; t <= seconds; t += 5)
    out.push({
      t,
      live: 10,
      started: 10,
      finished: 0,
      startFailures: 0,
      stalled: 0,
      dropped: 0,
      rejoined: 0,
      lostSeats: 0,
      lobbyDrops: 0,
      nonGameRejects: 0,
      latency: t * 2,
      http: t,
      httpErrors: 0,
      generatorCpu: 0.2,
      slots: [slot(10), slot(0, false)],
      ...at(t),
    });
  return out;
}

function data(over: Partial<ReleaseData>, r: Row[]): ReleaseData {
  const last = r[r.length - 1] as Row;
  return {
    args: {
      matches: 10,
      seconds: last.t,
      thinkMs: [2000, 8000],
      limitMin: 20,
      spike: null,
      deploy: null,
      restart: null,
      vmMemoryBytes: 2 ** 30,
    },
    rows: r,
    latencyMs: Array<number>(last.latency).fill(20),
    httpMs: Array<number>(last.http).fill(40),
    rejoinMs: [],
    deploy: null,
    restart: null,
    networkMs: 5,
    stackGone: false,
    ...over,
  };
}

const call = (t: number, ms: number, path = '/api/me', status = 200): TimedCall => ({
  t,
  method: 'GET',
  path,
  ms,
  status,
});
const phase = (d: ReleaseData, name: string) => judgeRelease(d).find((p) => p.name === name);

describe('release run: events own their minutes', () => {
  // A restart at 600 s: 20 clients in matches drop and come back, 3 sockets of a lobby drop, 2 starts fail and
  // 2 HTTP calls fail in its minutes; the calls in its minutes take 11 s.
  const r = rows(900, (t) => ({
    dropped: t >= 605 ? 23 : 0,
    lobbyDrops: t >= 605 ? 3 : 0,
    rejoined: t >= 620 ? 20 : 0,
    startFailures: t >= 605 ? 2 : 0,
    httpErrors: t >= 610 ? 2 : 0,
  }));
  const calls = [
    ...Array.from({ length: 400 }, (_, i) => call(i, 40)),
    ...Array.from({ length: 40 }, (_, i) => call(600 + i, 11_000)),
    ...Array.from({ length: 100 }, (_, i) => call(800 + i, 45)),
  ];
  const base = data({ rejoinMs: Array<number>(20).fill(6000), httpCalls: calls }, r);
  const d: ReleaseData = {
    ...base,
    args: { ...base.args, restart: { at: 600, cmd: 'restart' } },
    restart: { at: 600, doneAt: 610, code: 0, output: '' },
  };

  it('the soak judges what is outside them', () => {
    const soak = phase(d, 'soak');
    expect(soak?.pass).toBe(true);
    expect(soak?.numbers['httpP95Ms']).toBe(45);
  });

  it('the restart takes its start failures and HTTP errors, and counts only clients of a match', () => {
    const restart = phase(d, 'restart');
    expect(restart?.failures).toEqual(['matches not started 2', 'HTTP errors 2']);
    expect(restart?.numbers).toMatchObject({
      droppedSockets: 23,
      clientsBack: 20,
      lobbyDrops: 3,
      httpP95Ms: 11_000,
    });
  });

  it('a client of a match that is not back still fails the restart', () => {
    const late = rows(900, (t) => ({
      dropped: t >= 605 ? 23 : 0,
      lobbyDrops: t >= 605 ? 3 : 0,
      rejoined: t >= 620 ? 19 : 0,
    }));
    expect(phase({ ...d, rows: late, httpCalls: [] }, 'restart')?.failures).toEqual([
      '1 of 20 clients not back in 180 s',
    ]);
  });

  it('the deploy takes the failures of its minutes too', () => {
    const dr = rows(1200, (t) => ({
      startFailures: t >= 310 && t < 900 ? 1 : t >= 900 ? 2 : 0,
      slots:
        t < 300
          ? [slot(10), slot(0, false)]
          : t < 900
            ? [slot(Math.max(0, 10 - Math.floor((t - 300) / 60))), slot(Math.floor((t - 300) / 60))]
            : [slot(0, false), slot(10)],
    }));
    const b = data({}, dr);
    const dep: ReleaseData = {
      ...b,
      args: { ...b.args, deploy: { at: 300, cmd: 'roll' } },
      deploy: { at: 300, doneAt: 310, code: 0, output: '', probes: 3, probesFailed: 0 },
    };
    expect(phase(dep, 'deploy')?.failures).toEqual(['matches not started 1']);
    // The one at 900 s is outside the deploy's minutes: the soak's.
    expect(phase(dep, 'soak')?.failures).toEqual(['matches not started 1']);
  });
});

describe('release run: memory of a warm process', () => {
  it('starts one generation after the old slot is gone', () => {
    // Deploy at 300 s; the old slot is gone at 900 s; the new one grows with its first generation (to 2220 s:
    // 900 + 20 min + 2 min), then stays.
    const r = rows(4000, (t) => ({
      slots:
        t < 300
          ? [slot(10), slot(0, false)]
          : t < 900
            ? [slot(10 - Math.floor((t - 300) / 60)), slot(Math.floor((t - 300) / 60), true, 150)]
            : [slot(0, false), slot(10, true, t < 2220 ? 150 + (t - 900) / 12 : 260)],
    }));
    const b = data({}, r);
    const d: ReleaseData = {
      ...b,
      args: { ...b.args, deploy: { at: 300, cmd: 'roll' } },
      deploy: { at: 300, doneAt: 310, code: 0, output: '', probes: 3, probesFailed: 0 },
    };
    const soak = phase(d, 'soak');
    expect(soak?.numbers).toMatchObject({ memoryFromS: 2220, serverMemoryGrowthPct: 0 });
    // Still growing after it: a leak.
    const leak = rows(4000, (t) => ({
      slots: [slot(0, t < 900), slot(10, true, 150 + t / 12)],
    }));
    expect(phase({ ...d, rows: leak }, 'soak')?.failures[0]).toMatch(/^server memory grew/);
  });

  it('without a deploy: after the ramp and one generation, never before minute 30', () => {
    const r = rows(6000, () => ({}));
    const b = data({}, r);
    expect(phase(b, 'soak')?.numbers['memoryFromS']).toBe(1800);
    expect(phase({ ...b, args: { ...b.args, rampS: 1200 } }, 'soak')?.numbers['memoryFromS']).toBe(
      2520,
    );
  });
});

describe('release report', () => {
  it('places the HTTP time by part of the run and by path', () => {
    const r = rows(900, () => ({}));
    const base = data(
      {
        httpCalls: [
          call(10, 40),
          call(20, 50, '/api/inbox'),
          call(605, 11_000, '/api/friends', 502),
          call(800, 60),
        ],
      },
      r,
    );
    const d: ReleaseData = {
      ...base,
      args: { ...base.args, restart: { at: 600, cmd: 'restart' } },
      restart: { at: 600, doneAt: 610, code: 0, output: '' },
    };
    const text = httpLines(d).join('\n');
    expect(text).toContain('| soak outside the events | 3 |');
    expect(text).toContain('| restart (600–780 s) | 1 | 11000 | 11000 | 11000 | 1 |');
    expect(text).toContain('| GET /api/inbox, outside the events | 1 |');
    expect(text).toContain('605 · GET /api/friends · 11000 · 502');
    expect(httpLines(data({}, r))).toEqual([]);
  });

  it('lists the drops that did not end with the client back', () => {
    const d = data(
      {
        drops: [
          {
            t: 601,
            role: 'seat',
            matchId: 'm1',
            outcome: 'back',
            backMs: 19_000,
            tries: 6,
            lastError: null,
          },
          {
            t: 601,
            role: 'lobby',
            matchId: null,
            outcome: 'closed',
            backMs: null,
            tries: 0,
            lastError: null,
          },
        ],
      },
      rows(900, () => ({})),
    );
    const text = dropLines(d).join('\n');
    expect(text).toContain(
      '2 drops: back 1, lost 0, closed by the run while coming back 1, never back 0; in a room whose match had not started 1.',
    );
    expect(text).toContain('| 601 | lobby | – | closed | 0 | – |');
    expect(text).not.toContain('| m1 |');
  });
});

describe('release run: review fixes', () => {
  it('slow HTTP while the deploy switches slots fails the deploy', () => {
    const dr = rows(1200, (t) => ({
      slots:
        t < 300
          ? [slot(10), slot(0, false)]
          : t < 900
            ? [slot(Math.max(0, 10 - Math.floor((t - 300) / 60))), slot(Math.floor((t - 300) / 60))]
            : [slot(0, false), slot(10)],
    }));
    const b = data(
      { httpCalls: [call(100, 40), ...Array.from({ length: 20 }, (_, i) => call(310 + i, 900))] },
      dr,
    );
    const dep: ReleaseData = {
      ...b,
      args: { ...b.args, deploy: { at: 300, cmd: 'roll' } },
      deploy: { at: 300, doneAt: 310, code: 0, output: '', probes: 3, probesFailed: 0 },
    };
    expect(phase(dep, 'deploy')?.failures).toEqual(['HTTP p95 ms 900.0 > 300']);
  });

  it('a release run whose warm window is too short says memory was not judged', () => {
    // The old slot is never seen gone: the window is 30 min after the deploy (3300 s) to the restart (3600 s).
    const r = rows(4000, () => ({ slots: [slot(10), slot(1)] }));
    const b = data({}, r);
    const d: ReleaseData = {
      ...b,
      args: { ...b.args, deploy: { at: 1500, cmd: 'roll' }, restart: { at: 3600, cmd: 'restart' } },
      deploy: { at: 1500, doneAt: 1510, code: 0, output: '', probes: 3, probesFailed: 0 },
      restart: { at: 3600, doneAt: 3610, code: 0, output: '' },
    };
    expect(phase(d, 'soak')?.failures).toEqual([
      'server memory not judged: warm window 3300–3595 s is under 10 min',
    ]);
  });

  it('overlapping event windows take their failures off the soak once', () => {
    // One start failure inside both windows (600–780, 650–830), one outside them at 1000 s: the soak's.
    const r = rows(1200, (t) => ({ startFailures: t >= 1000 ? 2 : t >= 660 ? 1 : 0 }));
    const b = data({}, r);
    const d: ReleaseData = {
      ...b,
      args: { ...b.args, deploy: { at: 600, cmd: 'roll' }, restart: { at: 650, cmd: 'restart' } },
      deploy: { at: 600, doneAt: 610, code: 0, output: '', probes: 3, probesFailed: 0 },
      restart: { at: 650, doneAt: 660, code: 0, output: '' },
    };
    expect(phase(d, 'soak')?.failures).toContain('matches not started 1');
  });
});
