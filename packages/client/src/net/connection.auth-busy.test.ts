/**
 * Network audit r3 L2: with the database down the room refuses a new room or a code join with 503 «auth unavailable»
 * before «storage unavailable»; the hub says the server is busy, not «Немає зв'язку». A seat coming back keeps hubFailure.
 */
import { describe, expect, it } from 'vitest';
import { newRoomFailure } from './connection.ts';

describe('newRoomFailure', () => {
  it('reads both 503s of a server that cannot start a game as busy', () => {
    expect(newRoomFailure({ code: 503, message: 'auth unavailable' })).toBe('serverBusy');
    expect(newRoomFailure({ code: 503, message: 'storage unavailable' })).toBe('serverBusy');
  });
  it('leaves the rest as hubFailure does', () => {
    expect(newRoomFailure({ code: 503, message: 'match server unavailable' })).toBe('network');
    expect(newRoomFailure(new TypeError('Failed to fetch'))).toBe('network');
    expect(newRoomFailure({ code: 429 })).toBe('rateLimited');
  });
});
