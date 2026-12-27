/**
 * Code security audit r3 L3 (D435): a suspended user comes back to their own seat from a new device too, where the
 * seat token is not known: by the match id alone, with the same check as a seat token (D67, D353).
 */
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import type { GameAuth } from './auth/auth.ts';
import { MatchRoom } from './match-room.ts';

const MATCH = '00000000-0000-4000-8000-0000000000aa';
const LATER = new Date(Date.now() + 7 * 86_400_000);
const byId = { protocolVersion: PROTOCOL_VERSION, matchId: MATCH };

function fakeAuth(suspendedUntil: Date | null): GameAuth {
  return {
    api: {
      getSession: async () => ({
        user: { id: 'u1', nick: 'Лис 0001', finishedMatches: 0, suspendedUntil },
      }),
    },
  } as unknown as GameAuth;
}

/** A room with only what the checks read; `canReturn` stands for «an active seat in a match in play». */
function room(over: { canReturn: boolean; joined?: boolean; restored?: boolean }): MatchRoom {
  const r = Object.create(MatchRoom.prototype) as MatchRoom;
  Object.defineProperty(r, 'roomId', { value: MATCH });
  Object.assign(r, {
    restoredMatch: over.restored === true,
    joinedUsers: new Set(over.joined === true ? ['u1'] : []),
    canReturn: () => over.canReturn,
    admitsJoinById: () => true,
  });
  return r;
}

const before = MatchRoom.auth;
afterEach(() => {
  MatchRoom.auth = before;
  for (const r of [...MatchRoom.live]) if (r.roomId === MATCH) MatchRoom.live.delete(r);
});

describe('D435: a suspended user without a seat token', () => {
  it('comes back by the match id to a seat they played here', async () => {
    MatchRoom.auth = fakeAuth(LATER);
    MatchRoom.live.add(room({ canReturn: true, joined: true }));
    await expect(MatchRoom.onAuth('tok', byId)).resolves.toMatchObject({
      userId: 'u1',
      suspended: true,
    });
  });

  it('is still refused where they hold no seat in play, and by a room code', async () => {
    MatchRoom.auth = fakeAuth(LATER);
    MatchRoom.live.add(room({ canReturn: false }));
    await expect(MatchRoom.onAuth('tok', byId)).rejects.toMatchObject({ code: 403 });
    await expect(
      MatchRoom.onAuth('tok', { protocolVersion: PROTOCOL_VERSION, code: 'ABC234' }),
    ).rejects.toMatchObject({ code: 403, message: 'suspended' });
  });
});
