// @vitest-environment jsdom
/**
 * Issue 237, spec 129 decision 8: 13–17 see items for sale without «Купити» before any tap (`GET /api/me`). UX v2
 * «Повернення коштів»: a refunded field stops being the field of the player's rooms.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COSMETICS, type CosmeticItem } from '@rollisle/skins';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { ShopApi } from '../net/shop.ts';
import { Skins } from '../screens/Skins.tsx';
import {
  DEFAULT_ROOM_SKIN,
  forgetUnowned,
  roomSkinPref,
  setRoomSkinPref,
} from '../skin/roomSkin.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PAID = 'skin.paid';
const PACKS = { 'skin.ua': '/skins/ua/', 'skin.island': '/skins/island/', [PAID]: '/skins/paid/' };
const PAID_ITEM: CosmeticItem = {
  id: PAID,
  class: 'skin',
  nameKey: `cosmetic.${PAID}`,
  source: { kind: 'shop' },
  price: { tier: 't1' },
};

function memory(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: () => null,
    get length() {
      return data.size;
    },
  };
}

describe('purchase policy', () => {
  const api = (res: Response | Error) =>
    new ShopApi('https://s', 'tok', async () => {
      if (res instanceof Error) throw res;
      return res;
    });

  it('only an explicit purchaseAllowed: false hides «Купити»; the server still refuses with 403', async () => {
    const minor = Response.json({ policy: { purchaseAllowed: false } });
    expect(await api(minor).purchaseAllowed()).toBe(false);
    expect(await api(Response.json({ policy: { purchaseAllowed: true } })).purchaseAllowed()).toBe(
      true,
    );
    expect(await api(Response.json({})).purchaseAllowed()).toBe(true);
    expect(await api(new Response(null, { status: 401 })).purchaseAllowed()).toBe(true);
    expect(await api(new Error('offline')).purchaseAllowed()).toBe(true);
  });

  it('asks GET /api/me with the session', async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => Response.json({ policy: {} }));
    await new ShopApi('https://s', 'tok', fetchFn).purchaseAllowed();
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe('https://s/api/me');
    expect((init?.headers as Record<string, string>)['Authorization']).toBe('Bearer tok');
  });
});

describe('a refunded field', () => {
  const catalogue = [...COSMETICS, PAID_ITEM];

  it('stops being the field of the rooms; owned and base fields stay', () => {
    const storage = memory();
    setRoomSkinPref(PAID, storage);
    expect(forgetUnowned([PAID], storage, catalogue, PACKS)).toBe(PAID);
    expect(roomSkinPref(storage, PACKS)).toBe(PAID);
    expect(forgetUnowned([], storage, catalogue, PACKS)).toBe(DEFAULT_ROOM_SKIN);
    expect(roomSkinPref(storage, PACKS)).toBe(DEFAULT_ROOM_SKIN);
    setRoomSkinPref('skin.island', storage);
    expect(forgetUnowned([], storage, catalogue, PACKS)).toBe('skin.island');
  });
});

describe('«Скіни» for 13–17 and after a refund', () => {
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

  const server = (opts: { minor?: boolean; owned?: string[] }) =>
    vi.fn<typeof fetch>(async (url) => {
      const u = String(url);
      if (u.endsWith('/api/config')) return Response.json({ shopEnabled: true });
      if (u.includes('/api/shop/prices'))
        return Response.json({
          prices: { t1: { amountMinor: 9900, currency: 'UAH' } },
          items: { [PAID]: 't1' },
          waiverRequired: false,
        });
      if (u.endsWith('/api/me'))
        return Response.json({ policy: { purchaseAllowed: opts.minor !== true } });
      if (u.endsWith('/api/items')) return Response.json({ owned: opts.owned ?? [], wanted: [] });
      return Response.json({ appearance: {} });
    });

  const render = async (fetchFn: typeof fetch) => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Skins onBack={() => {}} fetchFn={fetchFn} packs={PACKS} />
        </I18nProvider>,
      ),
    );
    for (let i = 0; i < 8; i += 1) await act(() => new Promise((r) => setTimeout(r, 0)));
  };
  const row = (id: string) => host.querySelector(`[data-item="${id}"]`);

  it('an adult sees «Купити»', async () => {
    await render(server({}));
    expect(row(PAID)?.querySelector('[data-testid=skin-buy]')).not.toBeNull();
  });

  it('13–17: the item is listed without «Купити», before any tap', async () => {
    await render(server({ minor: true }));
    expect(row(PAID)).not.toBeNull();
    expect(row(PAID)?.querySelector('[data-testid=skin-buy]')).toBeNull();
  });

  it('a refunded field chosen for the rooms goes back to the default', async () => {
    localStorage.setItem('rl.roomSkin', PAID);
    await render(server({ owned: [] }));
    expect(localStorage.getItem('rl.roomSkin')).toBe(DEFAULT_ROOM_SKIN);
    expect(row('skin.ua')?.querySelector('[data-testid=skin-for-rooms]')).not.toBeNull();
  });

  it('an owned or base field chosen for the rooms stays', async () => {
    localStorage.setItem('rl.roomSkin', PAID);
    await render(server({ owned: [PAID] }));
    expect(localStorage.getItem('rl.roomSkin')).toBe(PAID);
    act(() => root.unmount());
    root = createRoot(host);
    localStorage.setItem('rl.roomSkin', 'skin.island');
    await render(server({ owned: [] }));
    // A base field stays chosen.
    expect(localStorage.getItem('rl.roomSkin')).toBe('skin.island');
    expect(row('skin.island')?.querySelector('[data-testid=skin-for-rooms]')).not.toBeNull();
  });
});
