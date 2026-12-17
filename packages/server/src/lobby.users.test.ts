/** #69: lobby seats belong to users; one seat per user; a restored table (#64) keeps each seat's user. */
import { describe, expect, it } from 'vitest';
import { hashToken, isNewcomer, Lobby } from './lobby.ts';

describe('Lobby with users (#69, D87)', () => {
  it('binds a slot to its user, refuses a second seat for the same user, knows newcomers', () => {
    const l = new Lobby(3);
    const a = l.join({ id: 'u-a', finishedMatches: 0 });
    expect(a?.slot).toBe(0);
    expect(l.join({ id: 'u-a', finishedMatches: 0 })).toBeNull();
    const b = l.join({ id: 'u-b', finishedMatches: 4 });
    expect(l.slotOfUser('u-a')).toBe(0);
    expect(l.slotOfUser('u-b')).toBe(b?.slot);
    expect(l.slotOfUser('u-c')).toBeNull();
    expect(l.list().map(isNewcomer)).toEqual([true, false]);
    // Without a user (no auth) nothing is known: not a newcomer.
    l.join();
    expect(l.list()[2]?.finishedMatches).toBeNull();
    expect(l.list().map(isNewcomer)).toEqual([true, false, false]);
  });

  it('reissue gives the member a new seat token and retires the old one', () => {
    const l = new Lobby(2);
    const a = l.join({ id: 'u-a', finishedMatches: 1 });
    if (a === null) throw new Error('join');
    const fresh = l.reissue(a.slot);
    expect(fresh).not.toBeNull();
    expect(l.slotOfToken(a.seatToken)).toBeNull();
    expect(l.slotOfToken(fresh ?? '')).toBe(a.slot);
    expect(l.reissue(5)).toBeNull();
  });

  it('a restored table keeps each human seat’s user, so a rejoin by session finds it', () => {
    const l = Lobby.restored(
      3,
      ['bot-0', 'human-1', 'human-0'],
      new Map([
        [1, hashToken('t1')],
        [2, hashToken('t0')],
      ]),
      new Map([[2, 'u-zero']]),
    );
    expect(l.slotOfUser('u-zero')).toBe(0);
    expect(l.member(1)?.userId).toBeNull();
    expect(l.slotOfToken('t1')).toBe(1);
    expect(l.seatOf(0)).toBe(2);
  });
});
