/**
 * Code security audit r3 L1 (D437): spectator reservations count against the room's spectator places before a socket
 * joins, and invite joins hold at most INVITE_PENDING_MAX reservations of a room at once, from any number of addresses.
 */
import { MAX_SPECTATORS, PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import type { GameAuth } from './auth/auth.ts';
import { INVITE_PENDING_MAX, MatchRoom } from './match-room.ts';

const MATCH = '00000000-0000-4000-8000-0000000000cc';
const spectate = { protocolVersion: PROTOCOL_VERSION, spectate: true, matchId: MATCH };

function room(): MatchRoom {
  const r = Object.create(MatchRoom.prototype) as MatchRoom;
  Object.defineProperty(r, 'roomId', { value: MATCH });
  Object.assign(r, { match: {}, spectators: new Set<string>() });
  return r;
}

const before = MatchRoom.auth;
afterEach(() => {
  MatchRoom.auth = before;
  for (const r of [...MatchRoom.live]) if (r.roomId === MATCH) MatchRoom.live.delete(r);
});

describe('D437: reservations of the whole room', () => {
  it(`spectators: ${MAX_SPECTATORS} reservations at once, the next one is refused`, async () => {
    // A session check is on; a spectator comes without a token.
    MatchRoom.auth = {} as GameAuth;
    MatchRoom.live.add(room());
    for (let i = 0; i < MAX_SPECTATORS; i++)
      await expect(MatchRoom.onAuth(undefined, spectate)).resolves.toBe(true);
    await expect(MatchRoom.onAuth(undefined, spectate)).rejects.toMatchObject({ code: 403 });
  });

  it(`invites: ${INVITE_PENDING_MAX} at once, whoever holds them; they expire after 15 s`, () => {
    const r = room();
    for (let i = 0; i < INVITE_PENDING_MAX; i++)
      expect(r.holdRejoin('invite', 1000, INVITE_PENDING_MAX)).toBe(true);
    expect(r.holdRejoin('invite', 1000, INVITE_PENDING_MAX)).toBe(false);
    expect(r.holdRejoin('invite', 1000 + 15_000, INVITE_PENDING_MAX)).toBe(true);
  });
});
