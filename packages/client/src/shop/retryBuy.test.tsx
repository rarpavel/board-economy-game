// @vitest-environment jsdom
/**
 * Scenario audit r2 group 6 L7: «Спробувати ще» after a failed payment reopens that item's buy card in «Скіни», once;
 * without the mark «Скіни» opens as before.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Skins } from '../screens/Skins.tsx';
import { markRetryBuy, takeRetryBuy } from './retryBuy.ts';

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

const server = vi.fn<typeof fetch>(async (url) => {
  const u = String(url);
  if (u.endsWith('/api/config')) return Response.json({ shopEnabled: true });
  if (u.includes('/api/shop/prices'))
    return Response.json({
      prices: { t1: { amountMinor: 9900, currency: 'UAH' } },
      items: { [PAID]: 't1' },
      waiverRequired: false,
    });
  if (u.endsWith('/api/me')) return Response.json({ policy: { purchaseAllowed: true } });
  if (u.endsWith('/api/items')) return Response.json({ owned: [], wanted: [] });
  return Response.json({ appearance: {} });
});

async function render(): Promise<void> {
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Skins onBack={() => {}} fetchFn={server} packs={PACKS} />
      </I18nProvider>,
    ),
  );
  for (let i = 0; i < 8; i += 1) await act(() => new Promise((r) => setTimeout(r, 0)));
}

describe('«Спробувати ще» after a failed payment', () => {
  it('the mark is read once', () => {
    markRetryBuy(PAID);
    expect(takeRetryBuy()).toBe(PAID);
    expect(takeRetryBuy()).toBeNull();
  });

  it('reopens the buy card of that item', async () => {
    markRetryBuy(PAID);
    await render();
    expect(host.querySelector('[data-testid=buy-cancel]')).not.toBeNull();
    expect(takeRetryBuy()).toBeNull();
  });

  it('without the mark no card opens', async () => {
    await render();
    expect(host.querySelector('[data-testid=buy-cancel]')).toBeNull();
  });
});
