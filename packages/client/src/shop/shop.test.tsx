// @vitest-environment jsdom
/** Issue 119 / 237: «Скіни» rows, the shop API client, the confirmation card and the checkout return page. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COSMETICS, type CosmeticItem } from '@rollisle/skins';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { checkoutUrl, formatPrice, parsePrices, ShopApi } from '../net/shop.ts';
import { BuyCard } from './BuyCard.tsx';
import { CheckoutReturn, checkoutFromUrl, SLOW_AFTER_MS } from './CheckoutReturn.tsx';
import { skinRows, type ShopView } from './skinRows.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const PRICE = { amountMinor: 9900, currency: 'UAH' };

describe('«Скіни» rows', () => {
  const view = (over: Partial<ShopView> = {}): ShopView => ({
    owned: [],
    wanted: [],
    worn: {},
    shopEnabled: false,
    prices: null,
    ...over,
  });

  it('board skins are unlocked, pawn sets and dice are chosen here, locked ones by level', () => {
    const skins = skinRows('skin', view());
    expect(skins.map((r) => r.item.id)).toEqual([
      'skin.ua',
      'skin.island',
      'skin.fantasy',
      'skin.space',
      'skin.steam',
      'skin.reef',
    ]);
    expect(skins.every((r) => r.state.kind === 'unlocked')).toBe(true);
    const dice = skinRows(
      'diceMaterial',
      view({ owned: ['diceMaterial.oak'], worn: { diceMaterial: 'diceMaterial.oak' } }),
    );
    expect(dice.find((r) => r.item.id === 'diceMaterial.oak')?.state).toEqual({ kind: 'chosen' });
    expect(dice.find((r) => r.item.id === 'diceMaterial.painted-ceramic')?.state).toEqual({
      kind: 'level',
      level: 10,
    });
  });

  it('an item for sale: want / wanted with the shop off, buy / no price with it on, «Уже твоє» when bought', () => {
    const paid: CosmeticItem = {
      id: 'skin.test',
      class: 'skin',
      nameKey: 'cosmetic.skin.test',
      source: { kind: 'shop' },
      price: { tier: 't1' },
    };
    {
      const of = (v: ShopView) =>
        skinRows('skin', v, [...COSMETICS, paid]).find((r) => r.item.id === 'skin.test');
      expect(of(view())?.state).toEqual({ kind: 'want' });
      expect(of(view({ wanted: ['skin.test'] }))?.state).toEqual({ kind: 'wanted' });
      expect(of(view({ shopEnabled: true }))?.state).toEqual({ kind: 'noPrice' });
      expect(of(view({ shopEnabled: true, prices: new Map([['t1', PRICE]]) }))?.state).toEqual({
        kind: 'buy',
        price: PRICE,
      });
      expect(of(view({ shopEnabled: true, owned: ['skin.test'] }))).toMatchObject({
        state: { kind: 'unlocked' },
        bought: true,
      });
    }
  });
});

describe('shop API', () => {
  it('reads integer prices and formats them with the currency', () => {
    const prices = parsePrices({
      prices: {
        t1: { amountMinor: 9900, currency: 'UAH', taxIncluded: true },
        t2: { amountMinor: 1.5, currency: 'EUR' },
      },
    });
    expect([...(prices?.keys() ?? [])]).toEqual(['t1']);
    expect(formatPrice('en', { amountMinor: 499, currency: 'EUR' })).toBe('€4.99');
    expect(formatPrice('uk', PRICE).replace(/\s/g, ' ')).toBe('99,00 ₴');
  });

  it('maps every purchase answer of spec 129 decision 4', async () => {
    const answer = (status: number, body: unknown) =>
      new ShopApi(
        'http://s',
        'tok',
        vi.fn<typeof fetch>(async () => Response.json(body, { status })),
      );
    const buy = (a: ShopApi) => a.purchase('skin.test', true, 'DE', 'uk');
    expect(
      await buy(answer(200, { checkoutId: ID, redirectUrl: '/dev/fake-checkout/s1' })),
    ).toEqual({
      ok: true,
      checkoutId: ID,
      redirectUrl: '/dev/fake-checkout/s1',
    });
    expect(await buy(answer(403, { error: 'needs_account' }))).toEqual({ refused: 'needsAccount' });
    expect(await buy(answer(403, { error: 'not_allowed' }))).toEqual({ refused: 'notAllowed' });
    expect(await buy(answer(409, { error: 'owned' }))).toEqual({ refused: 'owned' });
    expect(await buy(answer(422, { error: 'waiver_required' }))).toEqual({
      refused: 'waiverRequired',
    });
    expect(await buy(answer(503, { error: 'no_provider' }))).toEqual({ refused: 'unavailable' });
    const f = vi.fn<typeof fetch>(async () => Response.json({}, { status: 500 }));
    expect(await buy(new ShopApi('http://s', 'tok', f))).toEqual({ refused: 'failed' });
    expect(JSON.parse(String(f.mock.calls[0]?.[1]?.body))).toEqual({
      itemId: 'skin.test',
      platform: 'web',
      waiverAccepted: true,
      country: 'DE',
      locale: 'uk',
    });
    expect(checkoutUrl('http://s:2567', '/dev/fake-checkout/s1')).toBe(
      'http://s:2567/dev/fake-checkout/s1',
    );
    expect(checkoutUrl('http://s', 'javascript:alert(1)')).toBeNull();
    expect(checkoutFromUrl(`/shop/checkout/${ID}`)).toBe(ID);
    expect(checkoutFromUrl('/shop/checkout/x')).toBeNull();
  });
});

describe('purchase screens', () => {
  let host: HTMLDivElement;
  let root: Root;
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) await act(() => new Promise<void>((r) => setTimeout(r, 0)));
  };
  const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);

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
    vi.useRealTimers();
  });

  it('confirmation card: «Оплатити» only after the waiver, then the provider page', async () => {
    const f = vi.fn<typeof fetch>(async () =>
      Response.json({ checkoutId: ID, redirectUrl: '/dev/fake-checkout/s1' }),
    );
    const go = vi.fn<(url: string) => void>();
    const close = vi.fn();
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <BuyCard
            api={new ShopApi('http://s', 'tok', f)}
            itemId="skin.test"
            name="Тест"
            price="99,00 грн"
            country="PL"
            onClose={close}
            onOwned={() => undefined}
            onNotAllowed={() => undefined}
            go={go}
          />
        </I18nProvider>,
      ),
    );
    expect(q('buy-card')?.textContent).toContain('Предмет працює всюди, де ти входиш в акаунт');
    expect((q('buy-pay') as HTMLButtonElement).disabled).toBe(true);
    act(() => q('buy-waiver')?.click());
    act(() => q('buy-pay')?.click());
    await flush();
    expect(JSON.parse(String(f.mock.calls[0]?.[1]?.body))).toMatchObject({
      waiverAccepted: true,
      country: 'PL',
    });
    expect(go).toHaveBeenCalledWith(expect.stringMatching(/\/dev\/fake-checkout\/s1$/));
    act(() => q('buy-cancel')?.click());
    expect(close).toHaveBeenCalled();
  });

  it('a guest gets «Покупки зберігаються в акаунті» instead of paying', async () => {
    const f = vi.fn<typeof fetch>(async () =>
      Response.json({ error: 'needs_account' }, { status: 403 }),
    );
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <BuyCard
            api={new ShopApi('http://s', 'tok', f)}
            itemId="skin.test"
            name="Тест"
            price="99,00 грн"
            country={null}
            onClose={() => undefined}
            onOwned={() => undefined}
            onNotAllowed={() => undefined}
            go={() => undefined}
          />
        </I18nProvider>,
      ),
    );
    act(() => q('buy-waiver')?.click());
    act(() => q('buy-pay')?.click());
    await flush();
    expect(q('buy-needs-account')?.textContent).toBe('Покупки зберігаються в акаунті');
    expect(q('buy-pay')).toBeNull();
  });

  const checkout = async (statuses: string[], now?: () => number) => {
    const f = vi.fn<typeof fetch>(async () =>
      Response.json({ status: statuses.shift() ?? 'open', itemId: 'skin.test' }),
    );
    const done = vi.fn<(to: 'skins' | 'hub') => void>();
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <CheckoutReturn checkoutId={ID} onDone={done} fetchFn={f} {...(now ? { now } : {})} />
        </I18nProvider>,
      ),
    );
    await flush();
    return { f, done };
  };

  it('paid → «Скін твій»; failed → «Оплата не пройшла…»; cancelled → back without a message', async () => {
    await checkout(['paid']);
    expect(q('checkout')?.textContent).toContain('Скін твій');
    act(() => root.unmount());
    root = createRoot(host);
    await checkout(['failed']);
    expect(q('checkout')?.textContent).toContain('Оплата не пройшла. Гроші не списано');
    act(() => root.unmount());
    root = createRoot(host);
    const { done } = await checkout(['cancelled']);
    expect(done).toHaveBeenCalledWith('skins');
  });

  it('paid shows the bought item also when only the server sells it (round-4 audit u4 M5)', async () => {
    await checkout(['paid']);
    expect(q('checkout')?.querySelector('.checkout-item .skin-preview')).not.toBeNull();
    expect(q('checkout')?.querySelector('.checkout-item .skin-card-name')?.textContent).toBe(
      'skin.test',
    );
  });

  it('keeps polling while open and says «ще обробляється» after 30 s', async () => {
    let t = 0;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const f = vi.fn<typeof fetch>(async () =>
      Response.json({ status: 'open', itemId: 'skin.test' }),
    );
    const step = async (ms: number): Promise<void> => {
      for (let i = 0; i < 5; i++) await act(() => vi.advanceTimersByTimeAsync(i === 0 ? ms : 0));
    };
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <CheckoutReturn checkoutId={ID} onDone={() => undefined} fetchFn={f} now={() => t} />
        </I18nProvider>,
      ),
    );
    await step(0);
    expect(q('checkout')?.textContent).toContain('Чекаємо підтвердження оплати');
    t = SLOW_AFTER_MS;
    await step(2_000);
    expect(f.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(q('checkout')?.dataset['phase']).toBe('slow');
    expect(q('checkout')?.textContent).toContain('Оплата ще обробляється');
  });
});
