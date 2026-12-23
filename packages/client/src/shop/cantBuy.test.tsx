// @vitest-environment jsdom
/**
 * Scenario audit r2 group 5 M4: a 13–17 player sees why an item for sale has no «Купити», not a card that looks half-loaded. An adult sees «Купити» and no such line.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Skins } from '../screens/Skins.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PAID = 'skin.paid';
const PACKS = { 'skin.ua': '/skins/ua/', 'skin.island': '/skins/island/', [PAID]: '/skins/paid/' };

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

const server = (minor: boolean, priced = true) =>
  vi.fn<typeof fetch>(async (url) => {
    const u = String(url);
    if (u.endsWith('/api/config')) return Response.json({ shopEnabled: true });
    if (u.includes('/api/shop/prices'))
      return Response.json({
        prices: priced ? { t1: { amountMinor: 9900, currency: 'UAH' } } : {},
        items: { [PAID]: 't1' },
        waiverRequired: false,
      });
    if (u.endsWith('/api/me')) return Response.json({ policy: { purchaseAllowed: !minor } });
    if (u.endsWith('/api/items')) return Response.json({ owned: [], wanted: [] });
    return Response.json({ appearance: {} });
  });

async function render(fetchFn: typeof fetch, locale: 'uk' | 'en' = 'uk'): Promise<void> {
  act(() =>
    root.render(
      <I18nProvider locale={locale}>
        <Skins onBack={() => {}} fetchFn={fetchFn} packs={PACKS} />
      </I18nProvider>,
    ),
  );
  for (let i = 0; i < 8; i += 1) await act(() => new Promise((r) => setTimeout(r, 0)));
}
const row = (id: string) => host.querySelector(`[data-item="${id}"]`);

describe('«Купити» for 13–17', () => {
  it('a minor reads why there is no button', async () => {
    await render(server(true));
    expect(row(PAID)?.querySelector('[data-testid=skin-cant-buy]')?.textContent).toBe(
      'Цей предмет не можна купити в твоєму акаунті',
    );
    expect(row(PAID)?.querySelector('[data-testid=skin-buy]')).toBeNull();
  });

  it('in English', async () => {
    await render(server(true), 'en');
    expect(row(PAID)?.querySelector('[data-testid=skin-cant-buy]')?.textContent).toBe(
      "This item can't be bought on your account",
    );
  });

  it('also when the item has no price here', async () => {
    await render(server(true, false));
    expect(row(PAID)?.querySelector('[data-testid=skin-cant-buy]')).not.toBeNull();
    expect(row(PAID)?.querySelector('[data-testid=skin-no-price]')).toBeNull();
  });

  it('an adult has «Купити» and no such line', async () => {
    await render(server(false));
    expect(row(PAID)?.querySelector('[data-testid=skin-buy]')).not.toBeNull();
    expect(row(PAID)?.querySelector('[data-testid=skin-cant-buy]')).toBeNull();
  });
});
