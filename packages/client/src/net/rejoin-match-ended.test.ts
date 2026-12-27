/** Backlog C15, D08 (spec §25 З459): the server's «no such room» for a match that ended for good is told apart. */
import { describe, expect, it } from 'vitest';
import { isMatchEnded, isRetryable, isRoomMissing, roomGoneTracker } from './rejoin.ts';

describe('isMatchEnded', () => {
  it('522 «match ended» says the match is over; a plain 522 or another code does not', () => {
    expect(isMatchEnded({ code: 522, message: 'match ended' })).toBe(true);
    expect(isMatchEnded({ code: 522, message: 'room "x" not found' })).toBe(false);
    expect(isMatchEnded({ code: 410, message: 'match ended' })).toBe(false);
    expect(isMatchEnded(null)).toBe(false);
  });

  it('an older client reads it as before: a missing room, retried, gone after the 15 s rule', () => {
    const e = { code: 522, message: 'match ended' };
    expect(isRoomMissing(e)).toBe(true);
    expect(isRetryable(e)).toBe(true);
    const gone = roomGoneTracker(false);
    expect(gone(e, 0)).toBe(false);
  });
});
