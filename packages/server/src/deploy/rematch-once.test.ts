/** Network audit r2 N5: a draining slot that retries after a lost answer gets the room the peer already made. */
import { describe, expect, it } from 'vitest';
import type { PendingRematch } from '../match-room.ts';
import { onceForResultsRoom, REMATCH_MEMO_MS } from './rematch-elsewhere.ts';

const pending = (from?: string): PendingRematch => ({
  seats: 2,
  settings: {},
  ...(from === undefined ? {} : { from }),
  members: [{ userId: 'u1', finishedMatches: 3, botLevel: null }],
});

describe('onceForResultsRoom', () => {
  it('one room per results room; a failure or an old entry is forgotten', async () => {
    let n = 0;
    let fail = false;
    let t = 0;
    const make = onceForResultsRoom(
      () => (fail ? Promise.reject(new Error('down')) : Promise.resolve(`room-${++n}`)),
      () => t,
    );
    expect(await make(pending('r1'))).toBe('room-1');
    expect(await make(pending('r1'))).toBe('room-1');
    expect(await make(pending('r2'))).toBe('room-2');
    // No `from` (an older draining slot): every call makes a room, as before.
    expect(await make(pending())).toBe('room-3');
    expect(await make(pending())).toBe('room-4');

    fail = true;
    await expect(make(pending('r3'))).rejects.toThrow('down');
    fail = false;
    expect(await make(pending('r3'))).toBe('room-5');

    t = REMATCH_MEMO_MS + 1;
    expect(await make(pending('r1'))).toBe('room-6');
  });
});
