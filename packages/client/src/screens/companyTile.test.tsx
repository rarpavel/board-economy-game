// @vitest-environment jsdom
/** Spec §25 З730: «Зіграти ще раз разом» on the hub: who it names, one tap, a room someone already opened. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { parseCompany } from '../net/friends.ts';
import { TOKENS } from '../app/endpoint.ts';
import { CompanyTile } from './CompanyTile.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FRIENDS = [
  { userId: 'u1', nick: 'Оля' },
  { userId: 'u2', nick: 'Марко' },
];
const ANSWER = { company: { seats: 3, friends: FRIENDS }, invite: null as string | null };

describe('the company answer', () => {
  it('keeps well-formed friends; nobody, bad seats and other answers are null', () => {
    expect(parseCompany(ANSWER)).toEqual({ seats: 3, friends: FRIENDS, invite: null });
    expect(parseCompany({ ...ANSWER, invite: 'AbCd123456' })?.invite).toBe('AbCd123456');
    expect(parseCompany({ ...ANSWER, invite: '../x' })?.invite).toBeNull();
    expect(
      parseCompany({ company: { seats: 3, friends: [{ userId: 'u1' }, FRIENDS[1]] } })?.friends,
    ).toEqual([FRIENDS[1]]);
    for (const bad of [
      null,
      {},
      { company: null, invite: null },
      { company: { seats: 3, friends: [] } },
      { company: { seats: 9, friends: FRIENDS } },
      { company: { friends: FRIENDS } },
    ])
      expect(parseCompany(bad)).toBeNull();
  });
});

describe('the hub tile', () => {
  let root: Root;
  let box: HTMLElement;
  let answer: () => Response;
  const onGather = vi.fn();
  const onJoin = vi.fn();
  const fetchFn = vi.fn<typeof fetch>(async (url) =>
    String(url).endsWith('/accept') ? Response.json({ code: 'K7M2QX' }) : answer(),
  );
  const show = async (hidden = false, busy = false): Promise<void> => {
    await act(async () =>
      root.render(
        <I18nProvider locale="uk">
          <CompanyTile
            onGather={onGather}
            onJoin={onJoin}
            hidden={hidden}
            busy={busy}
            fetchFn={fetchFn}
          />
        </I18nProvider>,
      ),
    );
  };
  const tile = (): HTMLElement | null => box.querySelector('[data-testid="hub-company"]');
  const tap = async (): Promise<void> => act(async () => tile()?.click());

  beforeEach(() => {
    vi.spyOn(TOKENS, 'get').mockResolvedValue('tok');
    vi.clearAllMocks();
    answer = () => Response.json(ANSWER);
    box = document.createElement('div');
    document.body.append(box);
    root = createRoot(box);
  });
  afterEach(() => {
    act(() => root.unmount());
    box.remove();
    vi.restoreAllMocks();
  });

  it('names the friends and one tap calls them all with the seats of that match', async () => {
    await show();
    expect(tile()?.textContent).toContain('Оля, Марко');
    await tap();
    expect(onGather.mock.calls).toEqual([[3, FRIENDS]]);
    expect(onJoin).not.toHaveBeenCalled();
  });

  it('a double tap opens one room', async () => {
    await show();
    await act(async () => {
      tile()?.click();
    });
    expect(onGather).toHaveBeenCalledTimes(1);
    onGather.mockClear();
    let release = (): void => undefined;
    const wait = new Promise<void>((r) => (release = r));
    fetchFn.mockImplementationOnce(async () => {
      await wait;
      return answer();
    });
    await tap();
    await tap();
    expect(onGather).not.toHaveBeenCalled();
    await act(async () => release());
    expect(onGather).toHaveBeenCalledTimes(1);
  });

  it('joins the room one of them has opened meanwhile instead of a second one', async () => {
    await show();
    answer = () => Response.json({ ...ANSWER, invite: 'AbCd123456' });
    await tap();
    expect(onJoin.mock.calls).toEqual([['K7M2QX']]);
    expect(onGather).not.toHaveBeenCalled();
  });

  it('asks again at the tap: calls who is free now, and opens no empty room', async () => {
    await show();
    answer = () => Response.json({ ...ANSWER, company: { seats: 3, friends: [FRIENDS[1]] } });
    await tap();
    expect(onGather.mock.calls).toEqual([[3, [FRIENDS[1]]]]);
    answer = () => Response.json({ company: null, invite: null });
    await tap();
    expect(onGather).toHaveBeenCalledTimes(1);
    expect(tile()).toBeNull();
  });

  it('calls nobody the tile did not name', async () => {
    answer = () => Response.json({ ...ANSWER, company: { seats: 3, friends: [FRIENDS[0]] } });
    await show();
    answer = () => Response.json(ANSWER);
    await tap();
    expect(onGather.mock.calls).toEqual([[3, [FRIENDS[0]]]]);
  });

  it('a late answer does nothing once another room is opening or the hub is gone', async () => {
    for (const leave of [
      () => show(false, true),
      () => show(true),
      () => act(async () => root.render(null)),
    ]) {
      await show();
      let release = (): void => undefined;
      const wait = new Promise<void>((r) => (release = r));
      fetchFn.mockImplementationOnce(async () => {
        await wait;
        return Response.json({ ...ANSWER, invite: 'AbCd123456' });
      });
      await tap();
      await leave();
      await act(async () => release());
      expect(onGather).not.toHaveBeenCalled();
      expect(onJoin).not.toHaveBeenCalled();
    }
  });

  it('is not there without a company, on an older server, or while the hub hides it', async () => {
    answer = () => Response.json({ company: null, invite: null });
    await show();
    expect(tile()).toBeNull();
    answer = () => new Response(null, { status: 404 });
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(tile()).toBeNull();
    answer = () => Response.json(ANSWER);
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(tile()).not.toBeNull();
    await show(true);
    expect(tile()).toBeNull();
  });
});
