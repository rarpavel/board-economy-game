/** Network audit r4 M2: a page that wakes after the deadline still asks for the rematch that holds its seat. */
import { describe, expect, it, vi } from 'vitest';
import type { askMyReturn } from './myMatch.ts';
import { UNREACHABLE } from './myMatch.ts';
import {
  findRematch,
  REMATCH_FIND_AFTER_WAKE_MS,
  REMATCH_FIND_OFFLINE_MAX_MS,
} from './rematchFind.ts';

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

  it('a page frozen in the middle of the search asks again after it wakes', async () => {
    const answers = [null, { matchId: NEW, waiting: false }];
    const ask = vi.fn(async () => answers.shift() ?? null) as unknown as typeof askMyReturn;
    let t = 0;
    let frozen = false;
    const sleep = async (ms: number): Promise<void> => {
      // The first pause lasts until long after the deadline: the phone slept.
      t += frozen ? ms : 200_000;
      frozen = true;
    };
    const id = await findRematch('e', OLD, 60_000, {
      token: async () => 't',
      ask,
      now: () => t,
      sleep,
    });
    expect(id).toBe(NEW);
  });

  it('goes on while the server cannot be reached, and finds the rematch once it can', async () => {
    let calls = 0;
    const ask = vi.fn(async () => {
      calls += 1;
      return calls < 60 ? UNREACHABLE : { matchId: NEW, waiting: false };
    }) as unknown as typeof askMyReturn;
    const c = clockAt(0);
    // 60 asks 2 s apart: past the 10 s deadline, within the offline cap.
    expect(await findRematch('e', OLD, 10_000, { token: async () => 't', ask, ...c })).toBe(NEW);
  });

  it('gives up offline after the cap', async () => {
    const ask = vi.fn(async () => UNREACHABLE) as unknown as typeof askMyReturn;
    const c = clockAt(0);
    expect(await findRematch('e', OLD, 10_000, { token: async () => 't', ask, ...c })).toBeNull();
    expect(c.now()).toBeGreaterThanOrEqual(10_000);
    expect(c.now()).toBeLessThanOrEqual(10_000 + REMATCH_FIND_OFFLINE_MAX_MS + 2_000);
  });

  it('a wake past the deadline with the server answering «none» stops about 10 s later', async () => {
    const ask = vi.fn(async () => null) as unknown as typeof askMyReturn;
    const c = clockAt(200_000);
    expect(await findRematch('e', OLD, 100_000, { token: async () => 't', ask, ...c })).toBeNull();
    expect(c.now()).toBeGreaterThanOrEqual(200_000 + REMATCH_FIND_AFTER_WAKE_MS);
    expect(c.now()).toBeLessThan(200_000 + REMATCH_FIND_AFTER_WAKE_MS + 5_000);
  });
});
