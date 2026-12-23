// @vitest-environment jsdom
/** «Реванш разом» (D19, issue 99): who sees the link, the invite API and the friend's waiting screen. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { State } from '../board/model.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { createRematchLink, openCall, openInvite, rematchStatus } from '../net/invite.ts';
import { REMATCH_POLL_MS, RematchWait } from '../screens/RematchWait.tsx';
import { rematchTogetherOpen } from './callFriend.ts';
import type { SeatPresence } from './presence.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const state = (over: Record<string, unknown> = {}): State =>
  ({
    status: 'playing',
    round: 5,
    settings: { matchLimitMin: 20 },
    seats: [
      { seat: 0, status: 'active' },
      { seat: 1, status: 'active' },
    ],
    ...over,
  }) as unknown as State;

const presence = (control: 'bot' | 'substitute'): Map<number, SeatPresence> =>
  new Map([
    [0, { seat: 0, control: 'human', connected: true } as unknown as SeatPresence],
    [1, { seat: 1, control, connected: true } as unknown as SeatPresence],
  ]);

describe('rematchTogetherOpen (D19)', () => {
  // D19 ✎ З35: «Покликати друга» holds the first half of the match clock (10:00 of 20), «Реванш разом» the rest.
  const HALF = 10 * 60_000;

  it('opens from half of the match clock and on the results while a bot sits at the table', () => {
    expect(rematchTogetherOpen(state(), presence('bot'), 0, false, HALF)).toBe(true);
    expect(
      rematchTogetherOpen(state({ status: 'finished' }), presence('bot'), 0, false, HALF - 1),
    ).toBe(true);
    expect(rematchTogetherOpen(state(), presence('bot'), 0, false, HALF - 1)).toBe(false);
  });

  it('stays shut without a bot (a substitute is a person), for a spectator and in «Перша гра»', () => {
    expect(rematchTogetherOpen(state(), presence('substitute'), 0, false, HALF)).toBe(false);
    expect(rematchTogetherOpen(state(), presence('bot'), null, false, HALF)).toBe(false);
    expect(rematchTogetherOpen(state(), presence('bot'), 0, true, HALF)).toBe(false);
  });
});

describe('«Реванш разом» API', () => {
  it('creates the link; 409 is notInvitable', async () => {
    const ok = vi.fn<typeof fetch>(async () =>
      Response.json({ id: 'AbCd123456', path: '/c/AbCd123456' }),
    );
    expect(await createRematchLink('http://s', 'tok', 'm1', 'https://o', ok)).toEqual({
      link: 'https://o/c/AbCd123456',
    });
    expect(JSON.parse(String(ok.mock.calls[0]?.[1]?.body))).toEqual({
      kind: 'rematch',
      roomId: 'm1',
    });
    const full = vi.fn<typeof fetch>(async () => new Response(null, { status: 409 }));
    expect(await createRematchLink('', 'tok', 'm1', '', full)).toEqual({ refused: 'notInvitable' });
    expect(await createRematchLink('', null, 'm1', '', ok)).toEqual({ refused: 'failed' });
  });

  it('a rematch link leads to its match, and «Покликати друга» does not take it', async () => {
    const lead = vi.fn<typeof fetch>(async () =>
      Response.json({ kind: 'rematch', matchId: 'abc_1' }),
    );
    expect(await openInvite('', 'tok', 'AbCd123456', lead)).toEqual({
      kind: 'rematch',
      matchId: 'abc_1',
    });
    expect(await openCall('', 'tok', 'AbCd123456', lead)).toBeNull();
  });

  it('reads waiting, ready and gone; 403 is gone, a network failure is null', async () => {
    const answer = (body: unknown, status = 200) =>
      vi.fn<typeof fetch>(async () =>
        body === null ? new Response(null, { status }) : Response.json(body),
      );
    const post = answer({ status: 'waiting' });
    expect(await rematchStatus('http://s', 'tok', 'AbCd123456', true, post)).toEqual({
      status: 'waiting',
    });
    expect(post.mock.calls[0]?.[0]).toBe('http://s/api/invites/AbCd123456/rematch');
    expect(post.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(
      await rematchStatus(
        '',
        'tok',
        'AbCd123456',
        false,
        answer({ status: 'ready', roomId: 'r_9' }),
      ),
    ).toEqual({ status: 'ready', roomId: 'r_9' });
    expect(await rematchStatus('', 'tok', 'AbCd123456', false, answer({ status: 'gone' }))).toEqual(
      {
        status: 'gone',
      },
    );
    expect(await rematchStatus('', 'tok', 'AbCd123456', true, answer(null, 403))).toEqual({
      status: 'gone',
    });
    expect(await rematchStatus('', 'tok', 'AbCd123456', false, answer(null, 500))).toBeNull();
  });
});

describe('the friend waits for the rematch', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.setItem('rollisle.session', 'tok');
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    localStorage.clear();
    vi.useRealTimers();
  });

  it('accepts once, asks every 2 s and joins the room when it is ready', async () => {
    const answers = [
      { status: 'waiting' },
      { status: 'waiting' },
      { status: 'ready', roomId: 'r_9' },
    ];
    const fetchFn = vi.fn<typeof fetch>(async () => Response.json(answers.shift()));
    const onReady = vi.fn();
    const onGone = vi.fn();
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <RematchWait
            invite="AbCd123456"
            onReady={onReady}
            onGone={onGone}
            onHub={() => {}}
            fetchFn={fetchFn}
          />
        </I18nProvider>,
      ),
    );
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(host.textContent).toContain('Ти зіграєш у реванші');
    for (let i = 0; i < 2; i++) await act(async () => vi.advanceTimersByTimeAsync(REMATCH_POLL_MS));
    expect(fetchFn.mock.calls.map((c) => c[1]?.method)).toEqual(['POST', 'GET', 'GET']);
    expect(onReady).toHaveBeenCalledWith('r_9');
    expect(onGone).not.toHaveBeenCalled();
  });
});
