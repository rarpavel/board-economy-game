// @vitest-environment jsdom
/** Issue 237: the server's config (logins), its offer (items for sale, the waiver) and the card that follows them. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COSMETICS } from '@rollisle/skins';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { parseConfig, parseOffer, ShopApi } from '../net/shop.ts';
import { BuyCard } from './BuyCard.tsx';
import { skinRows, withOffer } from './skinRows.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('server config and offer', () => {
  it('logins: only the known ones in button order; an older server offers email only', () => {
    expect(parseConfig({ shopEnabled: true, logins: ['discord', 'email', 'steam'] })).toEqual({
      shopEnabled: true,
      logins: ['email', 'discord'],
    });
    expect(parseConfig({ shopEnabled: true, logins: [] }).logins).toEqual([]);
    expect(parseConfig({ shopEnabled: 'yes' })).toEqual({ shopEnabled: false, logins: ['email'] });
    expect(parseConfig(null)).toEqual({ shopEnabled: false, logins: ['email'] });
  });

  it('the offer: prices, items by tier, the waiver (asked unless the server says no)', () => {
    const offer = parseOffer({
      prices: { t1: { amountMinor: 499, currency: 'EUR', taxIncluded: true } },
      items: { 'skin.test': 't1', 'skin.bad': 5 },
      waiverRequired: false,
    });
    expect(offer?.prices.get('t1')).toEqual({ amountMinor: 499, currency: 'EUR' });
    expect([...(offer?.items ?? [])]).toEqual([['skin.test', 't1']]);
    expect(offer?.waiverRequired).toBe(false);
    expect(parseOffer({ prices: {} })?.waiverRequired).toBe(true);
    expect(parseOffer({})).toBeNull();
  });

  it("an item only the server sells is listed by id in its tab; a known one takes the server's tier", () => {
    const items = new Map([
      ['skin.test', 't1'],
      ['diceMaterial.oak', 't2'],
      ['frame.unknown', 't1'],
      ['nodot', 't1'],
    ]);
    const catalogue = withOffer(COSMETICS, items);
    expect(catalogue.find((i) => i.id === 'skin.test')).toMatchObject({
      class: 'skin',
      source: { kind: 'shop' },
      price: { tier: 't1' },
    });
    expect(catalogue.find((i) => i.id === 'diceMaterial.oak')?.price).toEqual({ tier: 't2' });
    expect(catalogue.filter((i) => i.id === 'frame.unknown')).toHaveLength(0);
    expect(withOffer(COSMETICS, null)).toBe(COSMETICS);
    const rows = skinRows(
      'skin',
      {
        owned: [],
        wanted: [],
        worn: {},
        shopEnabled: true,
        prices: new Map([['t1', { amountMinor: 499, currency: 'EUR' }]]),
      },
      catalogue,
    );
    expect(rows.find((r) => r.item.id === 'skin.test')?.state).toEqual({
      kind: 'buy',
      price: { amountMinor: 499, currency: 'EUR' },
    });
  });
});

describe('confirmation card without the waiver', () => {
  let host: HTMLDivElement;
  let root: Root;
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) await act(() => new Promise<void>((r) => setTimeout(r, 0)));
  };
  const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('outside the EU and GB «Оплатити» works at once; a 422 brings the waiver back', async () => {
    const answers = [
      Response.json({ error: 'waiver_required' }, { status: 422 }),
      Response.json({ checkoutId: '0f8fad5b-d9cb-469f-a165-70867728950e', redirectUrl: '/x' }),
    ];
    const f = vi.fn<typeof fetch>(async () => answers.shift() ?? Response.error());
    const go = vi.fn<(url: string) => void>();
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <BuyCard
            api={new ShopApi('http://s', 'tok', f)}
            itemId="skin.test"
            name="skin.test"
            price="$4.99"
            country="US"
            waiverRequired={false}
            onClose={() => undefined}
            onOwned={() => undefined}
            onNotAllowed={() => undefined}
            go={go}
          />
        </I18nProvider>,
      ),
    );
    expect(q('buy-waiver')).toBeNull();
    expect((q('buy-pay') as HTMLButtonElement).disabled).toBe(false);
    act(() => q('buy-pay')?.click());
    await flush();
    expect(JSON.parse(String(f.mock.calls[0]?.[1]?.body))).toMatchObject({
      waiverAccepted: false,
    });
    expect(q('buy-waiver')).not.toBeNull();
    expect((q('buy-pay') as HTMLButtonElement).disabled).toBe(true);
    act(() => q('buy-waiver')?.click());
    act(() => q('buy-pay')?.click());
    await flush();
    expect(JSON.parse(String(f.mock.calls[1]?.[1]?.body))).toMatchObject({ waiverAccepted: true });
    expect(go).toHaveBeenCalledOnce();
  });
});
