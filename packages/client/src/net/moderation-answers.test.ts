/** Safety audit r1 H2 (D313): the client reads the moderation answers instead of «no connection». */
import { describe, expect, it } from 'vitest';
import { joinFailure } from './connection.ts';
import { FriendsApi } from './friends.ts';
import { changeNick } from './profile.ts';

describe('D313 answers', () => {
  it('a room join refused as «suspended» is its own notice', () => {
    expect(joinFailure({ code: 403, message: 'suspended' })).toBe('suspended');
    expect(joinFailure({ code: 403, message: 'room is full' })).toBe('roomFull');
  });

  it('a friend request refused as «suspended»', async () => {
    const api = new FriendsApi('http://x', 't', async () =>
      Response.json({ error: 'suspended' }, { status: 403 }),
    );
    expect(await api.requestByCode('ABCD34')).toEqual({ refused: 'suspended' });
  });

  it('a typed nick refused while moderation holds it', async () => {
    const result = await changeNick('http://x', 't', { nick: 'Старий' }, 'uk', async () =>
      Response.json({ error: 'locked', until: '2027-01-01T00:00:00Z' }, { status: 403 }),
    );
    expect(result).toEqual({ ok: false, error: 'locked' });
  });
});
