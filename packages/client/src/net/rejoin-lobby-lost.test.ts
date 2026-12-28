/** Lobby crash (spec §25 З512): the server's «no such room» for a waiting room lost with a crash is told apart. */
import { describe, expect, it } from 'vitest';
import { isLobbyLost, isMatchEnded, isRetryable, roomGoneTracker } from './rejoin.ts';

describe('isLobbyLost', () => {
  it('522 «lobby lost» says the waiting room is gone; a plain 522, «match ended» or another code does not', () => {
    expect(isLobbyLost({ code: 522, message: 'lobby lost' })).toBe(true);
    expect(isLobbyLost({ code: 522, message: 'room "x" not found' })).toBe(false);
    expect(isLobbyLost({ code: 522, message: 'match ended' })).toBe(false);
    expect(isMatchEnded({ code: 522, message: 'lobby lost' })).toBe(false);
    expect(isLobbyLost({ code: 410, message: 'lobby lost' })).toBe(false);
    expect(isLobbyLost(null)).toBe(false);
  });

  it('an older client reads it as before: a missing room, retried, gone after the 15 s rule', () => {
    const e = { code: 522, message: 'lobby lost' };
    expect(isRetryable(e)).toBe(true);
    expect(roomGoneTracker(false)(e, 0)).toBe(false);
  });
});
