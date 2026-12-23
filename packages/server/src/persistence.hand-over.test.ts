/**
 * Network audit r1 H2: a room closes while storage is down (a match finished during the outage). Its writer is
 * handed to process timers and keeps writing with backoff until the journal and `finish` land; nothing is dropped.
 */
import type { MatchState } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import type { JournalEntry } from './match.ts';
import { MatchWriter, StorageHealth, type MatchStore, type WriterHost } from './persistence.ts';
import { roomSnapshot } from './room-snapshot.ts';

class Clock {
  t = 1_000_000;
  private timers: { at: number; fn: () => void; live: boolean }[] = [];
  setTimer = (fn: () => void, ms: number): { clear(): void } => {
    const timer = { at: this.t + ms, fn, live: true };
    this.timers.push(timer);
    return { clear: () => void (timer.live = false) };
  };
  /** Drops every timer, as a disposed room's clock does. */
  kill(): void {
    for (const x of this.timers) x.live = false;
  }
  async advance(ms: number): Promise<void> {
    const end = this.t + ms;
    for (;;) {
      await settle();
      const next = this.timers.filter((x) => x.live && x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (next === undefined) break;
      this.t = Math.max(this.t, next.at);
      next.live = false;
      next.fn();
    }
    this.t = end;
    await settle();
  }
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

function store(): MatchStore & { down: boolean; seqs: number[]; finished: boolean } {
  const s = {
    machineId: 'm-test',
    down: false,
    seqs: [] as number[],
    finished: false,
    createWaiting: () => Promise.resolve(),
    start: () => (s.down ? Promise.reject(new Error('db down')) : Promise.resolve()),
    append: ((_id: string, _expected: number, entries: readonly JournalEntry[]) => {
      if (s.down) return Promise.reject(new Error('db down'));
      s.seqs.push(...entries.map((e) => e.seq));
      return Promise.resolve({ ok: true as const });
    }) as MatchStore['append'],
    finish: () => {
      if (s.down) return Promise.reject(new Error('db down'));
      s.finished = true;
      return Promise.resolve();
    },
    ping: () => Promise.resolve(),
    abandon: () => Promise.resolve(),
  };
  return s;
}

const entry = (seq: number): JournalEntry => ({
  seq,
  actor: 'system',
  action: { type: 'SYS_GLOBAL_DRAW', seq, by: 'system', order: [] },
});

const host = (clock: Clock): WriterHost => ({
  now: () => clock.t,
  setTimer: clock.setTimer,
  onConflict: () => undefined,
  onPause: () => undefined,
  onResume: () => undefined,
});

describe('MatchWriter.handOver (network audit r1 H2)', () => {
  it('writes the journal and finish of a closed room once storage is back', async () => {
    const roomClock = new Clock();
    const s = store();
    const writer = new MatchWriter(s, 'match-1', null, 0, host(roomClock), new StorageHealth());
    s.down = true;
    for (const seq of [1, 2, 3]) {
      writer.enqueue({
        entries: [entry(seq)],
        state: { seq } as unknown as MatchState,
        room: roomSnapshot({
          clockMs: 0,
          auctionsSeen: 0,
          trades: [],
          turnCharge: { turnId: -1, ms: 0 },
        }),
      });
    }
    writer.finish();
    await roomClock.advance(5_000);
    expect(writer.pending).toBe(true);

    // The room is disposed: its clock and the retry on it are gone.
    roomClock.kill();
    const processClock = new Clock();
    processClock.t = roomClock.t;
    let landed = false;
    void writer.handOver(host(processClock), 600_000).then((ok) => (landed = ok));
    await processClock.advance(60_000);
    expect(landed).toBe(false);

    s.down = false;
    await processClock.advance(30_000);
    expect(s.seqs).toEqual([1, 2, 3]);
    expect(s.finished).toBe(true);
    expect(landed).toBe(true);
    expect(writer.pending).toBe(false);
  });

  it('gives up after its limit when storage never comes back, and frees the storage health', async () => {
    const clock = new Clock();
    const s = store();
    const health = new StorageHealth();
    const writer = new MatchWriter(s, 'match-2', null, 0, host(clock), health);
    s.down = true;
    writer.enqueue({
      entries: [entry(1)],
      state: { seq: 1 } as unknown as MatchState,
      room: roomSnapshot({
        clockMs: 0,
        auctionsSeen: 0,
        trades: [],
        turnCharge: { turnId: -1, ms: 0 },
      }),
    });
    let result: boolean | null = null;
    void writer.handOver(host(clock), 60_000).then((ok) => (result = ok));
    await clock.advance(61_000);
    expect(result).toBe(false);
    expect(writer.pending).toBe(false);
    expect(health.canStartMatches(clock.t)).toBe(true);
  });
});
