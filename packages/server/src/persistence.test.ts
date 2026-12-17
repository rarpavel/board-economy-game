/** MatchWriter (#63): order, batching, optimistic-lock conflict, buffer and pause, with a fake store and clock. */
import type { MatchState } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import type { AppendResult, SeatRow } from './db/matches-repo.ts';
import type { JournalEntry } from './match.ts';
import {
  MatchWriter,
  STORAGE_DEGRADED_MS,
  STORAGE_PAUSE_MS,
  StorageHealth,
  type MatchStore,
  type WriteGroup,
  type WriterHost,
} from './persistence.ts';
import { roomSnapshot } from './room-snapshot.ts';

class FakeClock {
  t = 1_000_000;
  private timers: { at: number; fn: () => void; live: boolean }[] = [];

  setTimer = (fn: () => void, ms: number): { clear(): void } => {
    const timer = { at: this.t + ms, fn, live: true };
    this.timers.push(timer);
    return { clear: () => void (timer.live = false) };
  };

  /** Moves time forward, firing due timers in order and letting their promises settle. */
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

/** Store whose writes succeed, fail or hang on demand; records what landed. */
class FakeStore implements MatchStore {
  readonly machineId = 'm-test';
  mode: 'ok' | 'fail' | 'hang' | 'conflict' = 'ok';
  started: SeatRow[] | null = null;
  finished = false;
  readonly written: JournalEntry[] = [];
  readonly batches: { expectedSeq: number; seqs: number[]; snapshotSeq: number }[] = [];
  calls = 0;

  createWaiting = (): Promise<void> => Promise.resolve();

  start = (_: string, seats: readonly SeatRow[]): Promise<void> => {
    if (this.mode === 'fail') return Promise.reject(new Error('db down'));
    this.started = [...seats];
    return Promise.resolve();
  };

  append: MatchStore['append'] = (_, expectedSeq, entries, snapshot) => {
    this.calls += 1;
    if (this.mode === 'hang') return new Promise<AppendResult>(() => undefined);
    if (this.mode === 'fail') return Promise.reject(new Error('db down'));
    if (this.mode === 'conflict') return Promise.resolve({ ok: false, reason: 'conflict' });
    const last = this.written[this.written.length - 1]?.seq ?? 0;
    if (last !== expectedSeq) return Promise.resolve({ ok: false, reason: 'conflict' });
    this.written.push(...entries);
    this.batches.push({ expectedSeq, seqs: entries.map((e) => e.seq), snapshotSeq: snapshot.seq });
    return Promise.resolve({ ok: true });
  };

  finish = (): Promise<void> => {
    this.finished = true;
    return Promise.resolve();
  };

  ping = (): Promise<void> => Promise.resolve();
  abandon = (): Promise<void> => Promise.resolve();
}

function entry(seq: number): JournalEntry {
  return {
    seq,
    actor: 'system',
    action: { type: 'SYS_GLOBAL_DRAW', seq, by: 'system', order: [] },
  };
}

function group(...seqs: number[]): WriteGroup {
  return {
    entries: seqs.map(entry),
    state: { seq: seqs[seqs.length - 1] } as unknown as MatchState,
    room: roomSnapshot({
      clockMs: 0,
      auctionsSeen: 0,
      trades: [],
      turnCharge: { turnId: -1, ms: 0 },
    }),
  };
}

function setup(seats: SeatRow[] | null = []) {
  const clock = new FakeClock();
  const store = new FakeStore();
  const health = new StorageHealth();
  const log: string[] = [];
  const host: WriterHost = {
    now: () => clock.t,
    setTimer: clock.setTimer,
    onConflict: () => log.push('conflict'),
    onPause: () => log.push('pause'),
    onResume: () => log.push('resume'),
  };
  const writer = new MatchWriter(store, 'match-1', seats, 0, host, health);
  return { clock, store, health, log, writer };
}

describe('MatchWriter (#63)', () => {
  it('writes the start, then every entry in seq order with the snapshot of the batch end', async () => {
    const { store, writer, clock } = setup([
      { seat: 0, userId: null, tokenHash: 'h', botLevel: null },
    ]);
    writer.enqueue(group(1, 2));
    writer.enqueue(group(3));
    writer.enqueue(group(4, 5));
    await clock.advance(0);
    await writer.flush();
    expect(store.started).toEqual([{ seat: 0, userId: null, tokenHash: 'h', botLevel: null }]);
    expect(store.written.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5]);
    // The first write waited for the start; the rest were batched while it was in flight.
    for (const b of store.batches) expect(b.snapshotSeq).toBe(b.seqs[b.seqs.length - 1]);
    expect(store.batches.map((b) => b.expectedSeq)).toEqual(
      store.batches.map((b) => (b.seqs[0] ?? 0) - 1),
    );
    expect(writer.writtenSeq).toBe(5);
  });

  it('a recovered match (seats null) does not write the start again', async () => {
    const { store, writer, clock } = setup(null);
    writer.enqueue(group(1));
    await clock.advance(0);
    expect(store.started).toBeNull();
    expect(store.written.map((e) => e.seq)).toEqual([1]);
  });

  it('conflict: stops writing and tells the room', async () => {
    const { store, writer, clock, log } = setup();
    store.mode = 'conflict';
    writer.enqueue(group(1));
    await clock.advance(0);
    expect(log).toEqual(['conflict']);
    store.mode = 'ok';
    writer.enqueue(group(2));
    await clock.advance(10_000);
    expect(store.written).toEqual([]);
  });

  it('an outage of 4 min is buffered: nothing lost, no pause', async () => {
    const { store, writer, clock, log, health } = setup();
    store.mode = 'fail';
    writer.enqueue(group(1));
    await clock.advance(5_000);
    writer.enqueue(group(2, 3));
    expect(health.canStartMatches(clock.t)).toBe(true);
    await clock.advance(STORAGE_DEGRADED_MS);
    // Degraded: no new matches while the oldest entry waits more than 10 s.
    expect(health.canStartMatches(clock.t)).toBe(false);
    await clock.advance(4 * 60_000 - 5_000 - STORAGE_DEGRADED_MS);
    store.mode = 'ok';
    // The next retry comes within the 8 s cap.
    await clock.advance(8_000);
    expect(log).toEqual([]);
    expect(store.written.map((e) => e.seq)).toEqual([1, 2, 3]);
    expect(health.canStartMatches(clock.t)).toBe(true);
  });

  it('an outage of 5 min + 1 s pauses the match, then resumes and writes the whole queue in order', async () => {
    const { store, writer, clock, log } = setup();
    store.mode = 'fail';
    writer.enqueue(group(1));
    await clock.advance(STORAGE_PAUSE_MS - 1);
    expect(log).toEqual([]);
    expect(writer.paused).toBe(false);
    await clock.advance(1001);
    expect(log).toEqual(['pause']);
    expect(writer.paused).toBe(true);
    store.mode = 'ok';
    await clock.advance(8_000);
    expect(log).toEqual(['pause', 'resume']);
    expect(writer.paused).toBe(false);
    expect(store.written.map((e) => e.seq)).toEqual([1]);
  });

  it('a write that never answers still pauses the match after 5 min', async () => {
    const { store, writer, clock, log } = setup();
    store.mode = 'hang';
    writer.enqueue(group(1));
    await clock.advance(STORAGE_PAUSE_MS + 1);
    expect(log).toEqual(['pause']);
  });

  it('finish is written after the last entry; flush waits for it', async () => {
    const { store, writer, clock } = setup();
    writer.enqueue(group(1, 2));
    writer.finish();
    const flushed = writer.flush();
    await clock.advance(0);
    await flushed;
    expect(store.written.map((e) => e.seq)).toEqual([1, 2]);
    expect(store.finished).toBe(true);
  });
});
