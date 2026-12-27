/** Network audit r4 M2: a page that wakes after the deadline still asks for the rematch that holds its seat. */
import { describe, expect, it, vi } from 'vitest';
import type { askMyReturn } from './myMatch.ts';
import { UNREACHABLE } from './myMatch.ts';
import { findRematch, REMATCH_FIND_AFTER_WAKE_MS } from './rematchFind.ts';

const OLD = '00000000-0000-4000-8000-000000000001';
const NEW = '00000000-0000-4000-8000-000000000002';

function clockAt(start: number): { now: () => number; sleep: (ms: number) => Promise<void> } {
  let t = start;
  return {
    now: () => t,
    sleep: async (ms) => {
      t += ms;
    },
  };
}

describe('findRematch after a late wake', () => {
  it('asks although the deadline passed while the page was frozen', async () => {
    const ask = vi.fn(async () => ({
      matchId: NEW,
      waiting: false,
    })) as unknown as typeof askMyReturn;
    const c = clockAt(200_000);
    expect(await findRematch('e', OLD, 100_000, { token: async () => 't', ask, ...c })).toBe(NEW);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('keeps asking a short while after the wake while the network comes back, then gives up', async () => {
    const spy = vi.fn(async () => UNREACHABLE);
    const ask = spy as unknown as typeof askMyReturn;
    const c = clockAt(200_000);
    expect(await findRematch('e', OLD, 100_000, { token: async () => 't', ask, ...c })).toBeNull();
    expect(spy.mock.calls.length).toBeGreaterThan(1);
    expect(c.now()).toBeGreaterThanOrEqual(200_000 + REMATCH_FIND_AFTER_WAKE_MS);
    expect(c.now()).toBeLessThan(200_000 + REMATCH_FIND_AFTER_WAKE_MS + 5_000);
  });
});
