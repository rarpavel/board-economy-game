/** Network audit r3 H2: the rematch that holds the seat is found through `/api/me/match` after a long drop. */
import { describe, expect, it, vi } from 'vitest';
import type { askMyReturn } from './myMatch.ts';
import { UNREACHABLE } from './myMatch.ts';
import { findRematch, REMATCH_FIND_EVERY_MS } from './rematchFind.ts';

const OLD = '00000000-0000-4000-8000-000000000001';
const NEW = '00000000-0000-4000-8000-000000000002';

function clock(): { now: () => number; sleep: (ms: number) => Promise<void> } {
  let t = 0;
  return {
    now: () => t,
    sleep: async (ms) => {
      t += ms;
    },
  };
}

describe('findRematch', () => {
  it('asks again while offline or still on the finished match, then returns the rematch', async () => {
    const answers = [
      UNREACHABLE,
      { matchId: OLD, waiting: false },
      { matchId: NEW, waiting: false },
    ];
    const ask = vi.fn(async () => answers.shift() ?? null) as unknown as typeof askMyReturn;
    const c = clock();
    const id = await findRematch('e', OLD, 60_000, { token: async () => 't', ask, ...c });
    expect(id).toBe(NEW);
    expect(ask).toHaveBeenCalledTimes(3);
    expect(c.now()).toBe(2 * REMATCH_FIND_EVERY_MS);
  });

  it('gives up at the deadline, and at once without a session', async () => {
    const ask = vi.fn(async () => null) as unknown as typeof askMyReturn;
    const c = clock();
    expect(await findRematch('e', OLD, 10_000, { token: async () => 't', ask, ...c })).toBeNull();
    expect(c.now()).toBeGreaterThanOrEqual(10_000);
    expect(
      await findRematch('e', OLD, 10_000, { token: async () => null, ask, ...clock() }),
    ).toBeNull();
  });

  it('a waiting room is not the rematch; stopping ends the search', async () => {
    const ask = vi.fn(async () => ({
      matchId: NEW,
      waiting: true,
    })) as unknown as typeof askMyReturn;
    let n = 0;
    const id = await findRematch('e', OLD, 60_000, {
      token: async () => 't',
      ask,
      ...clock(),
      stopped: () => ++n > 2,
    });
    expect(id).toBeNull();
    expect(ask).toHaveBeenCalledTimes(2);
  });
});
