// @vitest-environment jsdom
/** «Спробувати з ботами» (D76, D208; spec 119 decision 6): the trial token, the button in «Скіни → Поле», the start. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { ShopApi, type SkinTrial } from '../net/shop.ts';
import { Skins } from '../screens/Skins.tsx';
import { skinAnswered } from '../skin/roomSkin.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TOKEN = 'abcdefghijklmnop_-012345';
/** A paid field the server sells; this client draws it in these tests only. */
const PAID = 'skin.paid';
const PACKS = { 'skin.ua': '/skins/ua/', [PAID]: '/skins/paid/' };

describe('trial API', () => {
  const api = (res: Response | Error) =>
    new ShopApi('https://s', 'tok', async () => {
      if (res instanceof Error) throw res;
      return res;
    });

  it('gives the token for the skin, «limit» at 429, null for anything else', async () => {
    expect(await api(Response.json({ token: TOKEN, left: 2 })).trial(PAID)).toEqual({
      skin: PAID,
      token: TOKEN,
    });
    expect(await api(new Response(null, { status: 429 })).trial(PAID)).toBe('limit');
    expect(await api(new Response(null, { status: 500 })).trial(PAID)).toBeNull();
    expect(await api(Response.json({ token: 'short' })).trial(PAID)).toBeNull();
    expect(await api(new Error('offline')).trial(PAID)).toBeNull();
  });

  it('posts to the item trial route with the session', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => Response.json({ token: TOKEN, left: 2 }));
    await new ShopApi('https://s', 'tok', fetchFn).trial(PAID);
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('https://s/api/items/skin.paid/trial');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>)['Authorization']).toBe('Bearer tok');
  });
});

describe('a solo start waits for the room skin', () => {
  it('starts with nothing asked, once the room took the skin, or once it refused', () => {
    expect(skinAnswered(null, 'skin.ua', null)).toBe(true);
    const wait = { skin: PAID, rejection: null };
    expect(skinAnswered(wait, 'skin.ua', null)).toBe(false);
    expect(skinAnswered(wait, PAID, null)).toBe(true);
    expect(
      skinAnswered(wait, 'skin.ua', {
        type: 'rejected',
        clientActionId: null,
        code: 'INVALID_MESSAGE',
      }),
    ).toBe(true);
    // A rejection from before the ask does not count.
    const old = { type: 'rejected' };
    expect(skinAnswered({ skin: PAID, rejection: old }, 'skin.ua', old)).toBe(false);
  });
});

describe('«Спробувати з ботами» in «Скіни → Поле»', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    localStorage.clear();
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

  const server = (opts: { owned?: string[]; trial?: Response }) =>
    vi.fn<typeof fetch>(async (url) => {
      const u = String(url);
      if (u.endsWith('/api/config')) return Response.json({ shopEnabled: true });
      if (u.includes('/api/shop/prices'))
        return Response.json({
          prices: { t1: { amountMinor: 9900, currency: 'UAH' } },
          items: { [PAID]: 't1', 'skin.other': 't1' },
          waiverRequired: false,
        });
      if (u.endsWith('/trial')) return opts.trial ?? Response.json({ token: TOKEN, left: 2 });
      if (u.endsWith('/api/items')) return Response.json({ owned: opts.owned ?? [], wanted: [] });
      if (u.endsWith('/geo')) return Response.json({ country: 'UA' });
      return Response.json({ appearance: {}, owned: opts.owned ?? [] });
    });

  const render = async (fetchFn: typeof fetch, onTry?: (t: SkinTrial) => void) => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Skins
            onBack={() => {}}
            fetchFn={fetchFn}
            packs={PACKS}
            {...(onTry === undefined ? {} : { onTry })}
          />
        </I18nProvider>,
      ),
    );
    for (let i = 0; i < 8; i += 1) await act(() => new Promise((r) => setTimeout(r, 0)));
  };
  const row = (id: string) => host.querySelector(`[data-item="${id}"]`);
  const tryIn = (id: string) => row(id)?.querySelector<HTMLButtonElement>('[data-testid=skin-try]');

  it('shows only for a field the player lacks and the client can draw', async () => {
    await render(server({}), () => {});
    expect(tryIn(PAID)?.textContent).toBe('Спробувати з ботами');
    expect(row(PAID)?.querySelector('[data-testid=skin-buy]')).not.toBeNull();
    // No pack here: a match would deal on another field.
    expect(row('skin.other')).not.toBeNull();
    expect(tryIn('skin.other')).toBeNull();
    // A field the player has is chosen, not tried.
    expect(tryIn('skin.ua')).toBeNull();
  });

  it('none when owned, and none without a solo start to hand it to', async () => {
    await render(server({ owned: [PAID] }), () => {});
    expect(tryIn(PAID)).toBeNull();
    act(() => root.unmount());
    root = createRoot(host);
    await render(server({}));
    expect(tryIn(PAID)).toBeNull();
  });

  it('hands the token to the solo start', async () => {
    const onTry = vi.fn<(t: SkinTrial) => void>();
    await render(server({}), onTry);
    await act(async () => tryIn(PAID)?.click());
    for (let i = 0; i < 4; i += 1) await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(onTry).toHaveBeenCalledWith({ skin: PAID, token: TOKEN });
  });

  it('a second tap while the room opens spends no second try', async () => {
    const onTry = vi.fn<(t: SkinTrial) => void>();
    const fetchFn = server({});
    await render(fetchFn, onTry);
    await act(async () => tryIn(PAID)?.click());
    for (let i = 0; i < 4; i += 1) await act(() => new Promise((r) => setTimeout(r, 0)));
    await act(async () => tryIn(PAID)?.click());
    for (let i = 0; i < 4; i += 1) await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(fetchFn.mock.calls.filter(([u]) => String(u).endsWith('/trial'))).toHaveLength(1);
    expect(onTry).toHaveBeenCalledTimes(1);
  });

  it('after 3 today: a toast and no match', async () => {
    const onTry = vi.fn<(t: SkinTrial) => void>();
    await render(server({ trial: new Response(null, { status: 429 }) }), onTry);
    await act(async () => tryIn(PAID)?.click());
    for (let i = 0; i < 4; i += 1) await act(() => new Promise((r) => setTimeout(r, 0)));
    expect(onTry).not.toHaveBeenCalled();
    // The toast stack is a layer at the end of <body> (re-audit r3 u5 M5).
    expect(document.querySelector('[data-testid=skins-toast]')?.textContent).toBe(
      'Спроби цього поля на сьогодні скінчились',
    );
  });
});

describe('trial answers', () => {
  it('409: already owned', async () => {
    const api = new ShopApi('https://s', 'tok', async () =>
      Response.json({ error: 'owned' }, { status: 409 }),
    );
    expect(await api.trial(PAID)).toBe('owned');
  });
});
