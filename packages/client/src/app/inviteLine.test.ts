/** The room's line after invites: one friend, the whole company (З730), a call from the room itself. */
import { describe, expect, it } from 'vitest';
import { inviteLineOf } from './inviteLine.ts';

const ok = { ok: true } as const;

describe('the line after invites', () => {
  it('names one friend, or everyone the invite reached', () => {
    expect(inviteLineOf([{ nick: 'Оля', r: ok }])).toEqual({
      key: 'ui.friends.invitedTo',
      nick: 'Оля',
    });
    expect(
      inviteLineOf([
        { nick: 'Іван', r: { refused: 'inMatch' } },
        { nick: 'Оля', r: ok },
        { nick: 'Марко', r: ok },
      ]),
    ).toEqual({ key: 'ui.friends.invitedTo', nick: 'Оля, Марко' });
  });

  it('says nothing for a call from the room (the row does), and no name when it is unknown', () => {
    expect(inviteLineOf([{ r: ok }])).toBeNull();
    expect(inviteLineOf([{ nick: null, r: ok }])).toEqual({ key: 'ui.friends.invited' });
  });

  it('says why when no invite went', () => {
    const key = (refused: 'inMatch' | 'notFriends' | 'notWaiting' | 'failed') =>
      inviteLineOf([{ nick: 'Оля', r: { refused } }])?.key;
    expect(key('inMatch')).toBe('ui.friends.err.inMatch');
    expect(key('notFriends')).toBe('ui.friends.err.notFriends');
    expect(key('failed')).toBe('ui.hub.noConnection');
    expect(inviteLineOf([])).toBeNull();
  });
});
