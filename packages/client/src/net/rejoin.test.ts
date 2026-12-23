import { describe, expect, it } from 'vitest';
import { joinFailure } from './connection.ts';
import {
  isRetryable,
  isRoomMissing,
  rejoinDelay,
  rejoinWithBackoff,
  REJOIN_WINDOW_MS,
  RoomGoneError,
  ROOM_GONE_MIN_MS,
  roomGoneTracker,
  serverAnswered,
} from './rejoin.ts';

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

describe('who is at fault while rejoining (network audit r2 N3, N7)', () => {
  it('a 5xx or 522 answer is the server side; a fetch with no answer is this device', () => {
    expect(serverAnswered({ code: 502 })).toBe(true);
    expect(serverAnswered({ code: 503 })).toBe(true);
    expect(serverAnswered({ code: 522 })).toBe(true);
    expect(serverAnswered(new TypeError('Failed to fetch'))).toBe(false);
    expect(serverAnswered({ code: 'ECONNREFUSED' })).toBe(false);
    expect(serverAnswered({ code: 403 })).toBe(false);
  });

  it('the final «room gone» is not retried and reads as roomGone', () => {
    expect(isRoomMissing({ code: 522 })).toBe(true);
    expect(isRoomMissing({ code: 503 })).toBe(false);
    expect(isRetryable(new RoomGoneError())).toBe(false);
    expect(joinFailure(new RoomGoneError())).toBe('roomGone');
  });

  it('a room is gone only after 522s in a row that last longer than a lease, never after serverMoving', () => {
    const missing = { code: 522 };
    const gone = roomGoneTracker(false);
    expect(gone(missing, 0)).toBe(false);
    expect(gone(missing, 1_000)).toBe(false);
    // Three in 3.5 s: a routing lookup or a claim that failed once answers like this for a live match.
    expect(gone(missing, 3_500)).toBe(false);
    // Another answer starts the count over.
    expect(gone({ code: 503 }, 5_000)).toBe(false);
    expect(gone(missing, 6_000)).toBe(false);
    expect(gone(missing, 7_000)).toBe(false);
    expect(gone(missing, 6_000 + ROOM_GONE_MIN_MS)).toBe(true);

    const moving = roomGoneTracker(true);
    for (let t = 0; t <= 60_000; t += 8_000) expect(moving(missing, t)).toBe(false);
  });

  it('«no such room» is not taken for a server update', () => {
    expect(isRoomMissing({ code: 522 }) && serverAnswered({ code: 522 })).toBe(true);
  });
});
