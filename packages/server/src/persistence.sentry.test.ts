/** #74: the journal writer raises the Sentry ops events at the places #63 defines (conflict, pause). */
import type { MatchState } from '@rollisle/engine';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppendResult } from './db/matches-repo.ts';
import { reportOps } from './observability/sentry.ts';
import {
  MatchWriter,
  STORAGE_PAUSE_MS,
  StorageHealth,
  type MatchStore,
  type WriterHost,
} from './persistence.ts';
import { roomSnapshot } from './room-snapshot.ts';

vi.mock('./observability/sentry.ts', () => ({ reportOps: vi.fn(), reportError: vi.fn() }));

const timers: { at: number; fn: () => void; live: boolean }[] = [];
let now = 0;

async function advance(ms: number): Promise<void> {
  const end = now + ms;
  for (;;) {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    const next = timers.filter((x) => x.live && x.at <= end).sort((a, b) => a.at - b.at)[0];
    if (next === undefined) break;
    now = Math.max(now, next.at);
    next.live = false;
    next.fn();
  }
  now = end;
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

function writer(append: MatchStore['append']): MatchWriter {
  const store: MatchStore = {
    machineId: 'm-test',
    createWaiting: () => Promise.resolve(),
    start: () => Promise.resolve(),
    append,
    finish: () => Promise.resolve(),
    ping: () => Promise.resolve(),
    abandon: () => Promise.resolve(),
  };
  const host: WriterHost = {
    now: () => now,
    setTimer: (fn, ms) => {
      const t = { at: now + ms, fn, live: true };
      timers.push(t);
      return { clear: () => void (t.live = false) };
    },
    onConflict: () => undefined,
    onPause: () => undefined,
    onResume: () => undefined,
  };
  return new MatchWriter(store, 'match-1', [], 0, host, new StorageHealth());
}

function group(seq: number) {
  return {
    entries: [
      {
        seq,
        actor: 'system' as const,
        action: { type: 'SYS_GLOBAL_DRAW' as const, seq, by: 'system' as const, order: [] },
      },
    ],
    state: { seq } as unknown as MatchState,
    room: roomSnapshot({
      clockMs: 0,
      auctionsSeen: 0,
      trades: [],
      turnCharge: { turnId: -1, ms: 0 },
    }),
  };
}

beforeEach(() => {
  vi.mocked(reportOps).mockClear();
  timers.length = 0;
  now = 1_000_000;
});

describe('journal writer → Sentry ops events (#74)', () => {
  it('a conflict reports journal.conflict once', async () => {
    const w = writer(() => Promise.resolve<AppendResult>({ ok: false, reason: 'conflict' }));
    w.enqueue(group(1));
    await advance(10_000);
    expect(vi.mocked(reportOps).mock.calls).toEqual([['journal.conflict']]);
  });

  it('a pause reports storage.paused once', async () => {
    const w = writer(() => Promise.reject(new Error('db down')));
    w.enqueue(group(1));
    await advance(STORAGE_PAUSE_MS - 1);
    expect(reportOps).not.toHaveBeenCalled();
    await advance(60_000);
    expect(vi.mocked(reportOps).mock.calls).toEqual([['storage.paused']]);
  });
});
