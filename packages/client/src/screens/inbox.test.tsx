// @vitest-environment jsdom
/** Issue 110 decision 7: «Запросити» from a friend row and the hub inbox. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { FriendsApi, parseInbox } from '../net/friends.ts';
import { Friends } from './Friends.tsx';
import { InboxBanner } from './InboxBanner.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const INVITE = {
  id: 'AbCd123456',
  fromUserId: 'u1',
  nick: 'Оля',
  tag: 42,
  code: 'ABCD34',
  expiresAt: '2026-12-18T05:00:00Z',
};

describe('inbox API', () => {
  it('keeps well-formed invites, a null nick for a 13–17 inviter', () => {
    expect(
      parseInbox({
        requests: [],
        invites: [INVITE, { ...INVITE, id: 'x' }, { ...INVITE, nick: null }],
      }),
    ).toEqual([
      { id: 'AbCd123456', nick: 'Оля', tag: 42, expiresAt: INVITE.expiresAt },
      { id: 'AbCd123456', nick: null, tag: 42, expiresAt: INVITE.expiresAt },
    ]);
    expect(parseInbox({})).toBeNull();
  });

  it('invites to a room; 409 answers map to their refusal, the rest is failed', async () => {
    const api = (res: () => Response) =>
      new FriendsApi(
        'http://s',
        'tok',
        vi.fn<typeof fetch>(async () => res()),
      );
    const ok = vi.fn<typeof fetch>(async () => Response.json({ id: 'AbCd123456' }));
    expect(await new FriendsApi('http://s', 'tok', ok).inviteToRoom('u 1', 'room_1')).toEqual({
      ok: true,
    });
    expect(ok.mock.calls[0]?.[0]).toBe('http://s/api/friends/u%201/invite');
    expect(JSON.parse(String(ok.mock.calls[0]?.[1]?.body))).toEqual({ roomId: 'room_1' });
    expect(
      await api(() => Response.json({ refused: 'inMatch' }, { status: 409 })).inviteToRoom(
        'u',
        'r',
      ),
    ).toEqual({
      refused: 'inMatch',
    });
    expect(await api(() => new Response(null, { status: 403 })).inviteToRoom('u', 'r')).toEqual({
      refused: 'failed',
    });
  });

  it('accept gives the room code; a used invite gives null', async () => {
    const api = (res: () => Response) =>
      new FriendsApi(
        '',
        'tok',
        vi.fn<typeof fetch>(async () => res()),
      );
    expect(await api(() => Response.json({ code: 'ABCD34' })).acceptInvite('AbCd123456')).toBe(
      'ABCD34',
    );
    expect(
      await api(() => new Response(null, { status: 404 })).acceptInvite('AbCd123456'),
    ).toBeNull();
    expect(await api(() => Response.json({ code: 'ABCD34' })).acceptInvite('../x')).toBeNull();
  });
});

describe('screens', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    localStorage.setItem('rollisle.session', 'tok');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    localStorage.clear();
  });
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 6; i++) await act(async () => new Promise((r) => setTimeout(r, 0)));
  };
  const button = (text: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === text);

  it('the inbox banner joins by the accepted code, or dismisses with «Не зараз»', async () => {
    const posts: string[] = [];
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const u = String(url);
      if (init?.method === 'POST') {
        posts.push(u.replace(/^.*\/api/, ''));
        return Response.json({ code: 'ABCD34' });
      }
      return Response.json({
        requests: [],
        invites: [INVITE, { ...INVITE, id: 'ZzZz000000', nick: null }],
      });
    });
    const onJoin = vi.fn();
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <InboxBanner onJoin={onJoin} fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
    expect(host.textContent).toContain('Оля #0042 кличе в кімнату');
    await act(async () => button('Не зараз')?.click());
    await flush();
    expect(host.textContent).toContain('Тебе кличуть у кімнату');
    await act(async () => button('Приєднатися')?.click());
    await flush();
    expect(posts).toEqual([
      '/inbox/invites/AbCd123456/dismiss',
      '/inbox/invites/ZzZz000000/accept',
    ]);
    expect(onJoin).toHaveBeenCalledWith('ABCD34');
  });

  it('a friend row offers «Запросити», except while the friend is in a match', async () => {
    const fetchFn = vi.fn<typeof fetch>(async (url) =>
      String(url).endsWith('/recent')
        ? Response.json({ players: [] })
        : Response.json({
            code: 'ABCD',
            tag: 1,
            friends: [
              { userId: 'u1', nick: 'Оля', tag: 1, status: { kind: 'online' } },
              { userId: 'u2', nick: 'Гліб', tag: 2, status: { kind: 'inMatch', minutes: 5 } },
            ],
            incoming: [],
          }),
    );
    const onInvite = vi.fn();
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Friends onBack={() => {}} onInvite={onInvite} fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await flush();
    const invites = host.querySelectorAll<HTMLButtonElement>('[data-testid="invite-friend"]');
    expect(invites).toHaveLength(1);
    act(() => invites[0]?.click());
    expect(onInvite).toHaveBeenCalledWith('u1', 'Оля');
  });
});
