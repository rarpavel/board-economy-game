import { describe, expect, it } from 'vitest';
import { isRetryable, rejoinDelay, rejoinWithBackoff, REJOIN_WINDOW_MS } from './rejoin.ts';

function fakeClock() {
  const slept: number[] = [];
  let t = 0;
  return {
    slept,
    now: () => t,
    sleep: (ms: number) => {
      slept.push(ms);
      t += ms;
      return Promise.resolve();
    },
  };
}

describe('rejoin after a server restart (#64)', () => {
  it('backs off 0.5 → 1 → 2 → 4 → 8 s and stays at 8 s', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(rejoinDelay)).toEqual([
      500, 1000, 2000, 4000, 8000, 8000, 8000,
    ]);
  });

  it('retries «room not found yet» and network errors, not a refused seat', () => {
    expect(isRetryable({ code: 522 })).toBe(true);
    expect(isRetryable(new Error('ECONNREFUSED'))).toBe(true);
    expect(isRetryable({ code: 403, message: 'unknown seat token' })).toBe(false);
    expect(isRetryable({ code: 426 })).toBe(false);
  });

  it('succeeds once the room is back', async () => {
    const clock = fakeClock();
    let calls = 0;
    const r = await rejoinWithBackoff(
      () => (++calls < 4 ? Promise.reject({ code: 522 }) : Promise.resolve('room')),
      () => false,
      clock,
    );
    expect(r).toBe('room');
    expect(clock.slept).toEqual([500, 1000, 2000, 4000]);
  });

  it('gives up after 2 minutes; a final refusal is thrown at once', async () => {
    const clock = fakeClock();
    expect(
      await rejoinWithBackoff(
        () => Promise.reject({ code: 522 }),
        () => false,
        clock,
      ),
    ).toBeNull();
    expect(clock.now()).toBeGreaterThanOrEqual(REJOIN_WINDOW_MS);
    expect(clock.now()).toBeLessThan(REJOIN_WINDOW_MS + 8000);
    await expect(
      rejoinWithBackoff(
        () => Promise.reject({ code: 403, message: 'unknown seat token' }),
        () => false,
        fakeClock(),
      ),
    ).rejects.toMatchObject({ code: 403 });
  });

  it('stops when cancelled (the player left)', async () => {
    let calls = 0;
    const r = await rejoinWithBackoff(
      () => {
        calls++;
        return Promise.reject({ code: 522 });
      },
      () => calls >= 2,
      fakeClock(),
    );
    expect(r).toBeNull();
    expect(calls).toBe(2);
  });
});
