/**
 * Code security audit r2 M1 (D356): one person holds at most REJOIN_PENDING_MAX seat reservations of a room at once,
 * so joins in a loop cannot fill its places; a join frees one place, and reservations expire like Colyseus's.
 */
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { MatchRoom, REJOIN_PENDING_MAX } from './match-room.ts';

function room(): MatchRoom {
  const r = Object.create(MatchRoom.prototype) as MatchRoom;
  Object.assign(r, { pendingRejoins: new Map() });
  return r;
}

describe('D356: half-open rejoins per person', () => {
  it(`allows ${REJOIN_PENDING_MAX} at once, refuses more, and frees them after 15 s`, () => {
    const r = room();
    for (let i = 0; i < REJOIN_PENDING_MAX; i++) expect(r.holdRejoin('u:a', 1000 + i)).toBe(true);
    expect(r.holdRejoin('u:a', 2000)).toBe(false);
    expect(r.holdRejoin('u:b', 2000)).toBe(true);
    expect(r.holdRejoin('u:a', 1000 + 15_000 + REJOIN_PENDING_MAX)).toBe(true);
  });

  it('a join of that person frees one place, not all', () => {
    const r = room();
    for (let i = 0; i < REJOIN_PENDING_MAX; i++) r.holdRejoin('u:a', 1000);
    const client = { auth: { userId: 'a', finishedMatches: 0 } };
    // The rest of onJoin needs a live room; the count is cleared before it.
    expect(() =>
      r.onJoin(client as never, {
        protocolVersion: PROTOCOL_VERSION,
        matchId: '00000000-0000-4000-8000-0000000000bb',
      }),
    ).toThrow();
    expect(r.holdRejoin('u:a', 1000)).toBe(true);
    expect(r.holdRejoin('u:a', 1000)).toBe(false);
  });
});
