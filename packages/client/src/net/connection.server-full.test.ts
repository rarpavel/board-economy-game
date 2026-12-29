/** З880: a full server says so, also to a create that is not on the hub's own path. */
import { describe, expect, it } from 'vitest';
import { hubFailure, newRoomFailure } from './connection.ts';

describe('a full server', () => {
  it('is not the player’s network and not a broken server', () => {
    const e = { code: 503, message: 'server full' };
    expect(newRoomFailure(e)).toBe('serverFull');
    expect(hubFailure(e)).toBe('serverFull');
    expect(newRoomFailure({ code: 503, message: 'storage unavailable' })).toBe('serverBusy');
  });
});
