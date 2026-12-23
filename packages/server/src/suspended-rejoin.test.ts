/**
 * Code security audit r2 H1 (D313, D353): a seat token only marks a join as a rejoin. A suspended user gets past
 * the door with one only to come back to a match in play where they hold an active seat they already joined here
 * (or any seat of a restored match); a rematch seat or a «Покликати друга» seat is a new place and is refused.
 */
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import type { GameAuth } from './auth/auth.ts';
import { MatchRoom } from './match-room.ts';

const MATCH = '00000000-0000-4000-8000-0000000000aa';
const LATER = new Date(Date.now() + 7 * 86_400_000);
const rejoin = { protocolVersion: PROTOCOL_VERSION, matchId: MATCH, seatToken: 'made-up' };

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

describe('D353: a suspended user and a seat token', () => {
  it('is refused where they hold no seat in play: a «Покликати друга» or rematch seat is a new place', async () => {
    MatchRoom.auth = fakeAuth(LATER);
    MatchRoom.live.add(room({ canReturn: false }));
    await expect(MatchRoom.onAuth('tok', rejoin)).rejects.toMatchObject({
      code: 403,
      message: 'suspended',
    });
  });

  it('is refused at a rematch seat no socket of theirs joined yet', async () => {
    MatchRoom.auth = fakeAuth(LATER);
    MatchRoom.live.add(room({ canReturn: true, joined: false }));
    await expect(MatchRoom.onAuth('tok', rejoin)).rejects.toMatchObject({ code: 403 });
  });

  it('comes back to a seat they played here, or in a restored match', async () => {
    MatchRoom.auth = fakeAuth(LATER);
    MatchRoom.live.add(room({ canReturn: true, joined: true }));
    await expect(MatchRoom.onAuth('tok', rejoin)).resolves.toMatchObject({
      userId: 'u1',
      suspended: true,
    });
    expect(room({ canReturn: true, restored: true }).suspendedMayReturn('u1')).toBe(true);
    expect(room({ canReturn: false, restored: true }).suspendedMayReturn('u1')).toBe(false);
  });

  it('the room checks again on join (onAuth may run where the room is not live)', () => {
    const r = room({ canReturn: false });
    const client = { auth: { userId: 'u1', finishedMatches: 0, suspended: true } };
    expect(() => r.onJoin(client as never, rejoin)).toThrow('suspended');
  });

  it('a socket that joins is remembered, so the same user may come back after a drop', () => {
    const r = room({ canReturn: true });
    Object.assign(r, { devices: new Map(), looks: new Map() });
    expect(r.suspendedMayReturn('u1')).toBe(false);
    (r as unknown as { notePerson(u: unknown): void }).notePerson({
      userId: 'u1',
      finishedMatches: 0,
    });
    expect(r.suspendedMayReturn('u1')).toBe(true);
  });

  it('a user who is not suspended is not touched', async () => {
    MatchRoom.auth = fakeAuth(null);
    MatchRoom.live.add(room({ canReturn: false }));
    const u = await MatchRoom.onAuth('tok', rejoin);
    expect(u).toMatchObject({ userId: 'u1' });
    expect(u).not.toHaveProperty('suspended');
  });
});
