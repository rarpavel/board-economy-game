/** #93: the rematch count and the C14 offer in the room session. */
import { describe, expect, it } from 'vitest';
import type { ServerMessage } from '@rollisle/protocol';
import { applyMessage, dismissedPlayOn, emptySession } from './session.ts';

describe('session: rematch and «Грати далі»', () => {
  it('keeps the newest rematch count', () => {
    let s = emptySession('m1');
    s = applyMessage(s, { type: 'rematch', ready: [0], of: 3, msLeft: 20_000 });
    s = applyMessage(s, { type: 'rematch', ready: [0, 2], of: 3, msLeft: 14_000 });
    expect(s.rematch).toEqual({ type: 'rematch', ready: [0, 2], of: 3, msLeft: 14_000 });
  });

  it('rematchRoom leaves the session as it is (the app follows it)', () => {
    const s = emptySession('m1');
    expect(applyMessage(s, { type: 'rematchRoom', roomId: 'abc123' })).toBe(s);
  });

  it('shows the play-on offer until the player closes it', () => {
    let s = applyMessage(emptySession('m1'), { type: 'playOnOffer', seq: 41 });
    expect(s.playOn?.seq).toBe(41);
    s = dismissedPlayOn(s);
    expect(s.playOn).toBeNull();
    expect(dismissedPlayOn(s)).toBe(s);
  });
});

describe('session: newcomer room (Р6-К7)', () => {
  const lobby = (newcomer: boolean): Extract<ServerMessage, { type: 'lobby' }> => ({
    type: 'lobby',
    code: 'ABC234',
    host: 0,
    you: 0,
    seats: 3,
    members: [
      { slot: 0, connected: true },
      { slot: 1, connected: true, newcomer },
    ],
  });

  it('remembers a newcomer in the waiting room through the start', () => {
    let s = applyMessage(emptySession('m1'), lobby(true));
    expect(s.newcomerRoom).toBe(true);
    s = applyMessage(s, lobby(false));
    expect(s.newcomerRoom).toBe(false);
  });
});
