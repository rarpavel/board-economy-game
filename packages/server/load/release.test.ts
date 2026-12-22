import { describe, expect, it } from 'vitest';
import { judgeRelease, type ReleaseData, type Row, type SlotSample } from './release.ts';

const slot = (matches: number, up = true, lagMs = 12): SlotSample => ({
  up,
  matches,
  lagMs: up ? lagMs : null,
  rssBytes: up ? 200 * 2 ** 20 : null,
});

/** One row every 5 s; counters grow as `at` says. */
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

const phase = (d: ReleaseData, name: string) => judgeRelease(d).find((p) => p.name === name);

describe('judgeRelease', () => {
  it('passes a quiet soak and names what broke one', () => {
    expect(
      judgeRelease(
        data(
          {},
          rows(600, () => ({})),
        ),
      ),
    ).toEqual([expect.objectContaining({ name: 'soak', pass: true })]);
    const bad = data(
      {},
      rows(600, (t) => ({
        dropped: t >= 300 ? 2 : 0,
        stalled: t >= 400 ? 1 : 0,
        slots: [slot(10, true, t === 200 ? 80 : 12), slot(0, false)],
      })),
    );
    expect(phase(bad, 'soak')?.failures).toEqual([
      'stalled matches 1',
      'dropped sockets outside the restart 2',
      'event-loop lag p99 ms 80.0 > 50',
    ]);
  });

  it('spike: the latency of its window decides', () => {
    const r = rows(1200, () => ({}));
    const d = data({}, r);
    const slow = d.latencyMs.map((v, i) => (i >= 300 * 2 && i < 720 * 2 ? 400 : v));
    const args = { ...d.args, spike: { at: 300, matches: 5 } };
    expect(phase({ ...d, args }, 'spike')?.pass).toBe(true);
    expect(phase({ ...d, args, latencyMs: slow }, 'spike')?.failures).toEqual([
      'client p95 ms 400.0 > 250',
    ]);
  });

  it('deploy: nobody dropped, new matches only on the new slot, the old slot gone', () => {
    const good = rows(1200, (t) => ({
      slots:
        t < 300
          ? [slot(10), slot(0, false)]
          : t < 900
            ? [slot(Math.max(0, 10 - Math.floor((t - 300) / 60))), slot(Math.floor((t - 300) / 60))]
            : [slot(0, false), slot(10)],
    }));
    const base = data({}, good);
    const args = { ...base.args, deploy: { at: 300, cmd: 'roll' } };
    const deploy = { at: 300, doneAt: 310, code: 0, output: '', probes: 3, probesFailed: 0 };
    const ok = phase({ ...base, args, deploy }, 'deploy');
    expect(ok?.pass).toBe(true);
    expect(ok?.numbers).toMatchObject({ oldSlot: 0, oldSlotGoneAfterS: 600, matchesOnOldSlot: 10 });

    const bad = rows(1200, (t) => ({
      dropped: t >= 320 ? 4 : 0,
      // the old slot takes a new match after the deploy and never exits
      slots: t < 300 ? [slot(10), slot(0, false)] : [slot(t >= 600 ? 11 : 10), slot(0)],
    }));
    expect(
      phase({ ...data({}, bad), args, deploy: { ...deploy, probesFailed: 1 } }, 'deploy')?.failures,
    ).toEqual([
      'dropped sockets 4',
      '1 new matches on the draining slot',
      'no matches on the new slot',
      '1 of 3 joins to a match of the old slot failed',
      'the old slot still runs 11 matches at the end',
    ]);
    expect(phase({ ...base, args }, 'deploy')?.failures).toEqual(['the deploy did not run']);
  });

  it('restart: every dropped client is back within 20 s, and its drops are not the soak’s', () => {
    const r = rows(900, (t) => ({
      dropped: t >= 605 ? 20 : 0,
      rejoined: t >= 620 ? 20 : 0,
    }));
    const base = data({ rejoinMs: Array<number>(20).fill(6000) }, r);
    const args = { ...base.args, restart: { at: 600, cmd: 'restart' } };
    const restart = { at: 600, doneAt: 610, code: 0, output: '' };
    const all = judgeRelease({ ...base, args, restart });
    expect(all.map((p) => [p.name, p.pass])).toEqual([
      ['soak', true],
      ['restart', true],
    ]);
    expect(all[1]?.numbers).toMatchObject({ droppedSockets: 20, clientsBack: 20, backP95S: 6 });

    const slow = { ...base, args, restart, rejoinMs: Array<number>(18).fill(25_000) };
    const late = rows(900, (t) => ({
      dropped: t >= 605 ? 20 : 0,
      rejoined: t >= 640 ? 18 : 0,
      lostSeats: t >= 730 ? 2 : 0,
    }));
    expect(phase({ ...slow, rows: late }, 'restart')?.failures).toEqual([
      '2 of 20 clients not back in 180 s',
      'seats lost 2',
      'back in the seat p95 s 25.0 > 20',
    ]);
  });

  it('soak: memory of one process over the quiet part, and a stack that went away', () => {
    const mem = (mb: number): SlotSample => ({ ...slot(10), rssBytes: mb * 2 ** 20 });
    const grows = rows(3600, (t) => ({
      slots: [mem(t < 1800 ? 150 : 200 + (t - 1800) / 60), slot(0, false)],
    }));
    expect(phase(data({}, grows), 'soak')?.failures).toEqual([
      'server memory grew 15% from 1800 s to 3600 s',
    ]);
    const steady = rows(3600, (t) => ({ slots: [mem(t < 1800 ? 150 : 200), slot(0, false)] }));
    expect(phase(data({}, steady), 'soak')?.numbers).toMatchObject({ serverMemoryGrowthPct: 0 });
    expect(phase(data({ stackGone: true }, steady), 'soak')?.failures).toEqual([
      'the stack stopped answering: the run ended early',
    ]);
  });

  it('spike: the latency must be back once the spike’s matches ended', () => {
    const d = data(
      {},
      rows(3000, () => ({})),
    );
    const args = { ...d.args, spike: { at: 600, matches: 5 } };
    // The spike's matches are gone at 600 + 120 + 20 min + 2 min = 2040 s; the 5 min after it are still slow.
    const slow = d.latencyMs.map((v, i) => (i >= 2040 * 2 && i < 2340 * 2 ? 90 : v));
    expect(phase({ ...d, args, latencyMs: slow }, 'spike')?.failures).toEqual([
      'client p95 ms 90.0 after the spike, 20.0 before it',
    ]);
  });

  it('deploy: a sample the old slot did not answer is not a new match', () => {
    const r = rows(1200, (t) => ({
      slots:
        t < 300
          ? [slot(10), slot(0, false)]
          : t === 400
            ? [slot(0, false), slot(3)]
            : t < 900
              ? [slot(8), slot(3)]
              : [slot(0, false), slot(10)],
    }));
    const base = data({}, r);
    const args = { ...base.args, deploy: { at: 300, cmd: 'roll' } };
    const deploy = { at: 300, doneAt: 320, code: 0, output: '', probes: 3, probesFailed: 0 };
    expect(phase({ ...base, args, deploy }, 'deploy')?.pass).toBe(true);
  });
});
