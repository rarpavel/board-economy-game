/** #110 decision 9: the `players` message. */
import { describe, expect, it } from 'vitest';
import { ServerMessage } from './server.ts';

describe('players message (#110 decision 9)', () => {
  it('accepts user id, nick or null, tag or null per seat', () => {
    const msg = {
      type: 'players',
      seats: [
        { seat: 0, userId: 'u-1', nick: 'Оля', tag: 42 },
        { seat: 2, userId: 'u-2', nick: null, tag: null },
      ],
    };
    expect(ServerMessage.parse(msg)).toEqual(msg);
  });

  it('refuses extra keys, empty nicks, tags past 9999 and more seats than a room has', () => {
    const seat = { seat: 0, userId: 'u-1', nick: 'Оля', tag: 1 };
    const bad = [
      { type: 'players', seats: [{ ...seat, email: 'x' }] },
      { type: 'players', seats: [{ ...seat, nick: '' }] },
      { type: 'players', seats: [{ ...seat, tag: 10_000 }] },
      { type: 'players', seats: Array.from({ length: 6 }, () => seat) },
    ];
    for (const m of bad) expect(ServerMessage.safeParse(m).success).toBe(false);
  });
});
