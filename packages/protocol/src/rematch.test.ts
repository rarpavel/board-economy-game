/** #93 decision 4 (rematch) and C14 / D243 («дограти проти бота»): additive messages, no existing schema changes. */
import { describe, expect, it } from 'vitest';
import { REMATCH_MESSAGE, RematchCommand } from './client.ts';
import { ServerMessage } from './server.ts';

const ROOM = '7f1c9a52-3d4e-4b6a-8c2d-1e2f3a4b5c6d';

describe('rematch', () => {
  it('client: a bare rematch vote, nothing else', () => {
    expect(REMATCH_MESSAGE).toBe('rematch');
    expect(RematchCommand.parse({ type: 'rematch' })).toEqual({ type: 'rematch' });
    expect(RematchCommand.safeParse({ type: 'rematch', seat: 0 }).success).toBe(false);
    expect(RematchCommand.safeParse({}).success).toBe(false);
  });

  it('server: rematch broadcast with ready seats, humans connected and the window left', () => {
    const m = { type: 'rematch', ready: [0, 2], of: 3, msLeft: 14_500 };
    expect(ServerMessage.parse(m)).toEqual(m);
    expect(ServerMessage.safeParse({ ...m, ready: [0, 1, 2, 3, 4, 5] }).success).toBe(false);
    expect(ServerMessage.safeParse({ ...m, of: 6 }).success).toBe(false);
    expect(ServerMessage.safeParse({ ...m, msLeft: -1 }).success).toBe(false);
    expect(ServerMessage.safeParse({ ...m, msLeft: 1.5 }).success).toBe(false);
    expect(ServerMessage.safeParse({ ...m, deadline: 1 }).success).toBe(false);
  });

  it('server: rematchRoom names the new match', () => {
    expect(ServerMessage.parse({ type: 'rematchRoom', roomId: ROOM })).toEqual({
      type: 'rematchRoom',
      roomId: ROOM,
    });
    expect(ServerMessage.safeParse({ type: 'rematchRoom' }).success).toBe(false);
    expect(ServerMessage.safeParse({ type: 'rematchRoom', roomId: '' }).success).toBe(false);
  });

  it('server: playOnOffer carries the seq only', () => {
    expect(ServerMessage.parse({ type: 'playOnOffer', seq: 41 })).toEqual({
      type: 'playOnOffer',
      seq: 41,
    });
    expect(ServerMessage.safeParse({ type: 'playOnOffer', seq: 41, seat: 1 }).success).toBe(false);
  });
});
