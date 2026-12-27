// @vitest-environment jsdom
/**
 * Scenario audit r5 g6 L-3: a payment page closed without paying took the player back to «Скіни» without a word.
 * «Скіни» now says once that the payment was not completed and nothing was charged.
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
      return Response.json({ status: paid, itemId: 'skin.test' });
    return Response.json({}, { status: 404 });
  });
}

describe('«Скіни» after a cancelled payment (scenario audit r5 g6 L-3)', () => {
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

  const skins = async (status: string): Promise<void> => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Skins onBack={() => {}} fetchFn={server(status)} />
        </I18nProvider>,
      ),
    );
    await flush();
  };

  it('says once that nothing was charged, until «Зрозуміло»', async () => {
    const done = vi.fn();
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <CheckoutReturn checkoutId={ID} onDone={done} fetchFn={server('cancelled')} />
        </I18nProvider>,
      ),
    );
    await flush();
    expect(done).toHaveBeenCalledWith('skins');
    await skins('cancelled');
    const note = q('[data-testid="skins-cancelled"]');
    expect(note?.textContent).toContain('Оплату не завершено. Гроші не списано');
    act(() => note?.querySelector<HTMLButtonElement>('button')?.click());
    expect(q('[data-testid="skins-cancelled"]')).toBeNull();
    // Opened again later: said once only.
    act(() => root.unmount());
    root = createRoot(host);
    await skins('cancelled');
    expect(q('[data-testid="skins-cancelled"]')).toBeNull();
  });

  it('a paid purchase says nothing of it', async () => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <CheckoutReturn checkoutId={ID} onDone={() => {}} fetchFn={server('paid')} />
        </I18nProvider>,
      ),
    );
    await flush();
    act(() => root.unmount());
    root = createRoot(host);
    await skins('paid');
    expect(q('[data-testid="skins-cancelled"]')).toBeNull();
  });
});
