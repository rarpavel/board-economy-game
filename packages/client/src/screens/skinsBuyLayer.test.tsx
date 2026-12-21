// @vitest-environment jsdom
/**
 * Round 2 re-audit H10: «Купити» opens the confirmation card over the screen (not under the grid, where a phone's tab
 * bar hid it), the list behind is inert, Esc and the scrim close the card first; the paid page shows the item and
 * «Обрати зараз» picks it.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { CheckoutReturn } from '../shop/CheckoutReturn.tsx';
import { Skins } from './Skins.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ID = '0b7f4d6e-3a52-4c1e-9f0a-6d2b8c4e1a77';

function server(paid: string): typeof fetch {
  return vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    if (url.endsWith('/api/config')) return Response.json({ shopEnabled: true, logins: ['email'] });
    if (url.endsWith('/api/items')) return Response.json({ owned: [], wanted: [] });
    if (url.endsWith('/api/profile/appearance')) return Response.json({ appearance: {} });
    if (url.endsWith('/api/me')) return Response.json({ policy: { purchaseAllowed: true } });
    if (url.includes('/api/shop/prices'))
      return Response.json({
        prices: { t1: { amountMinor: 99, currency: 'EUR', taxIncluded: true } },
        items: { 'skin.test': 't1' },
      });
    if (url.endsWith(`/api/purchases/${ID}`))
      return Response.json({ status: 'paid', itemId: paid });
    return Response.json({}, { status: 404 });
  });
}

describe('«Скіни» purchase layer and paid page (re-audit H10)', () => {
  let host: HTMLDivElement;
  let root: Root;
  const flush = async (): Promise<void> => {
    for (let i = 0; i < 8; i++) await act(() => new Promise<void>((r) => setTimeout(r, 0)));
  };
  const q = (sel: string) => host.querySelector<HTMLElement>(sel);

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

  it('the card opens over the screen with the list inert; Esc closes the card, not the screen', async () => {
    const back = vi.fn();
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Skins onBack={back} fetchFn={server('skin.test')} />
        </I18nProvider>,
      ),
    );
    await flush();
    act(() => q('[data-item="skin.test"] [data-testid="skin-buy"]')?.click());
    expect(q('.buy-layer [data-testid="buy-card"]')).not.toBeNull();
    expect(q('.skins-body')?.hasAttribute('inert')).toBe(true);
    // The kit checkbox: the native input keeps the test id, the row is the label.
    expect(q('[data-testid="buy-waiver-row"]')?.tagName).toBe('LABEL');
    expect(q('[data-testid="buy-cancel"]')?.className).toContain('rl-btn2');
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(q('.buy-layer')).toBeNull();
    expect(back).not.toHaveBeenCalled();
    act(() => q('[data-item="skin.test"] [data-testid="skin-buy"]')?.click());
    act(() => q('[data-testid="buy-scrim"]')?.click());
    expect(q('.buy-layer')).toBeNull();
  });

  it('paid: the item is shown, «Обрати зараз» makes a bought field the field of the rooms', async () => {
    const done = vi.fn();
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <CheckoutReturn checkoutId={ID} onDone={done} fetchFn={server('skin.island')} />
        </I18nProvider>,
      ),
    );
    await flush();
    expect(q('[data-testid="checkout"]')?.dataset['phase']).toBe('paid');
    expect(q('.checkout-item .skin-preview')).not.toBeNull();
    act(() => q('[data-testid="checkout-choose"]')?.click());
    await flush();
    expect(localStorage.getItem('rl.roomSkin')).toBe('skin.island');
    expect(done).toHaveBeenCalledWith('skins');
  });
});
