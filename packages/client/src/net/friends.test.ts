import { describe, expect, it, vi } from 'vitest';
import { FriendsApi, parseFriends, sortFriends, type Friend } from './friends.ts';

const REQ = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('parseFriends (issue 110 decision 3)', () => {
  it('keeps valid rows, drops broken ones, unknown status reads as hidden', () => {
    const v = parseFriends({
      code: 'ABCD34',
      tag: 42,
      friends: [
        { userId: 'u1', nick: 'Кіт', tag: 7, status: { kind: 'online' } },
        { userId: 'u2', nick: 'Пес', tag: null, status: { kind: 'inMatch', minutes: 12 } },
        { userId: 'u3', nick: 'Лис', tag: 1, status: { kind: 'lastSeen', days: 3 } },
        { userId: 'u4', nick: 'Сич', tag: 1, status: { kind: 'weird' } },
        { nick: 'без id' },
      ],
      incoming: [
        { id: REQ, nick: 'Їжак', tag: 12 },
        { id: 'not-a-uuid', nick: 'Злий', tag: 1 },
      ],
    });
    expect(v?.code).toBe('ABCD34');
    expect(v?.friends.map((f) => f.status.kind)).toEqual([
      'online',
      'inMatch',
      'lastSeen',
      'hidden',
    ]);
    expect(v?.incoming.map((r) => r.nick)).toEqual(['Їжак']);
  });

  it('rejects a body without code or lists', () => {
    expect(parseFriends(null)).toBeNull();
    expect(parseFriends({ friends: [], incoming: [] })).toBeNull();
    expect(parseFriends({ code: 'ABCD34', friends: [] })).toBeNull();
  });
});

describe('sortFriends (UX v2 §4.1)', () => {
  it('online first, then in a match, then the rest in server order', () => {
    const f = (userId: string, status: Friend['status']): Friend => ({
      userId,
      nick: userId,
      tag: null,
      status,
    });
    const sorted = sortFriends([
      f('a', { kind: 'hidden' }),
      f('b', { kind: 'inMatch', minutes: 1 }),
      f('c', { kind: 'online' }),
      f('d', { kind: 'lastSeen', days: 1 }),
    ]);
    expect(sorted.map((x) => x.userId)).toEqual(['c', 'b', 'a', 'd']);
  });
});

describe('FriendsApi', () => {
  it('sends the bearer token and reads refusals', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      Response.json({ refused: 'ownCode' }, { status: 409 }),
    );
    const api = new FriendsApi('http://x', 'tok', fetchFn);
    expect(await api.requestByCode('ABCD34')).toEqual({ refused: 'ownCode' });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('http://x/api/friends/requests');
    expect((init?.headers as Record<string, string>)['Authorization']).toBe('Bearer tok');
    expect(JSON.parse(String(init?.body))).toEqual({ source: 'code', code: 'ABCD34' });
  });

  it('429 → rate, unknown refusal or network error → failed, ok passes through', async () => {
    const rate = new FriendsApi(
      '',
      't',
      vi.fn<typeof fetch>(async () => new Response(null, { status: 429 })),
    );
    expect(await rate.requestByCode('ABCD34')).toEqual({ refused: 'rate' });
    const odd = new FriendsApi(
      '',
      't',
      vi.fn<typeof fetch>(async () => Response.json({ refused: 'x' }, { status: 409 })),
    );
    expect(await odd.requestByCode('ABCD34')).toEqual({ refused: 'failed' });
    const down = new FriendsApi(
      '',
      't',
      vi.fn<typeof fetch>(async () => Promise.reject(new Error('net'))),
    );
    expect(await down.requestByCode('ABCD34')).toEqual({ refused: 'failed' });
    const ok = new FriendsApi(
      '',
      't',
      vi.fn<typeof fetch>(async () => Response.json({ ok: 'accepted' })),
    );
    expect(await ok.requestByCode('ABCD34', 'link')).toEqual({ ok: 'accepted' });
  });

  it('decide refuses a non-uuid id without a request; remove uses DELETE', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => Response.json({}));
    const api = new FriendsApi('', 't', fetchFn);
    expect(await api.decide('../x', true)).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(await api.decide(REQ, false)).toBe(true);
    expect(fetchFn.mock.calls[0]?.[0]).toBe(`/api/friends/requests/${REQ}/decline`);
    expect(await api.remove('u/1')).toBe(true);
    expect(fetchFn.mock.calls[1]?.[0]).toBe('/api/friends/u%2F1');
    expect(fetchFn.mock.calls[1]?.[1]?.method).toBe('DELETE');
  });
});
