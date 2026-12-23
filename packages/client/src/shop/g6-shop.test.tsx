// @vitest-environment jsdom
/**
 * Scenario audit g6 (22.12): a bought field without a pack says it cannot be chosen yet (H1-H1); «Скіни» names a
 * refunded purchase (H2-H1); a payment still in progress keeps «Купити» waiting and settles on screen (H2-M1, H2-M2).
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Skins } from '../screens/Skins.tsx';
import { CheckoutReturn, SLOW_AFTER_MS } from './CheckoutReturn.tsx';
import {
  PENDING_CHECKOUT_KEY,
  clearPending,
  markPending,
  pendingCheckout,
} from './pendingCheckout.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
// An item only the server sells (as in minors.test).
const PAID = 'skin.paid';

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
  vi.useRealTimers();
});

const q = (id: string): HTMLElement | null => host.querySelector(`[data-testid="${id}"]`);
const settle = async (): Promise<void> => {
  for (let i = 0; i < 8; i += 1) await act(() => new Promise((r) => setTimeout(r, 0)));
};

describe('H1-H1: «Обрати зараз» for a field this client cannot draw yet', () => {
  const paid = async (itemId: string) => {
    const f = vi.fn<typeof fetch>(async () => Response.json({ status: 'paid', itemId }));
    const done = vi.fn<(to: 'skins' | 'hub') => void>();
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <CheckoutReturn checkoutId={ID} onDone={done} fetchFn={f} />
        </I18nProvider>,
      ),
    );
    await settle();
    return done;
  };

  it('says the field is yours but not in the game yet, and leads to «Скіни»', async () => {
    const done = await paid('skin.test');
    expect(q('checkout-not-yet')?.textContent).toBe(
      "Поле вже твоє. Обрати його для кімнат можна буде, щойно воно з'явиться в грі",
    );
    expect(q('checkout-choose')?.textContent).toBe('До «Скінів»');
    await act(async () => q('checkout-choose')?.click());
    expect(done).toHaveBeenCalledWith('skins');
  });

  it('a field with a pack keeps «Обрати зараз»', async () => {
    await paid('skin.island');
    expect(q('checkout-not-yet')).toBeNull();
    expect(q('checkout-choose')?.textContent).toBe('Обрати зараз');
  });
});

describe('H2-M1: the return page marks a payment still in progress', () => {
  it('another settled checkout leaves the mark of the open one', () => {
    markPending({ checkoutId: 'a', itemId: PAID, since: Date.now() });
    clearPending('b');
    expect(pendingCheckout(Date.now())?.checkoutId).toBe('a');
    clearPending('a');
    expect(pendingCheckout(Date.now())).toBeNull();
  });

  it('marks it when slow, clears it once settled', async () => {
    let t = 0;
    const statuses = ['open', 'open', 'paid'];
    const f = vi.fn<typeof fetch>(async () =>
      Response.json({ status: statuses.shift() ?? 'paid', itemId: PAID }),
    );
    vi.useFakeTimers();
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <CheckoutReturn checkoutId={ID} onDone={() => undefined} fetchFn={f} now={() => t} />
        </I18nProvider>,
      ),
    );
    await act(async () => vi.advanceTimersByTimeAsync(0));
    t = SLOW_AFTER_MS;
    await act(async () => vi.advanceTimersByTimeAsync(5_000));
    expect(pendingCheckout(t)?.itemId).toBe(PAID);
    await act(async () => vi.advanceTimersByTimeAsync(30_000));
    expect(localStorage.getItem(PENDING_CHECKOUT_KEY)).toBeNull();
  });
});

describe('«Скіни»: refund and payment in progress', () => {
  const server = (o: { refunded?: string[]; status?: () => string; owned?: () => string[] }) =>
    vi.fn<typeof fetch>(async (url) => {
      const u = String(url);
      if (u.endsWith('/api/config')) return Response.json({ shopEnabled: true });
      if (u.includes('/api/shop/prices'))
        return Response.json({
          prices: { t1: { amountMinor: 9900, currency: 'UAH' } },
          items: { [PAID]: 't1' },
          waiverRequired: false,
        });
      if (u.endsWith('/api/me')) return Response.json({ policy: { purchaseAllowed: true } });
      if (u.endsWith('/api/items'))
        return Response.json({ owned: o.owned?.() ?? [], wanted: [], refunded: o.refunded ?? [] });
      if (u.includes('/api/purchases/'))
        return Response.json({ status: o.status?.() ?? 'open', itemId: PAID });
      if (u.includes('/api/profile/progress')) return Response.json({});
      return Response.json({ appearance: {}, owned: o.owned?.() ?? [] });
    });
  const render = async (fetchFn: typeof fetch) => {
    act(() =>
      root.render(
        <I18nProvider locale="uk">
          <Skins onBack={() => {}} fetchFn={fetchFn} />
        </I18nProvider>,
      ),
    );
    await settle();
  };

  it('H2-H1: names the refunded item once; «Зрозуміло» hides it on this device', async () => {
    const f = server({ refunded: ['skin.test'] });
    await render(f);
    expect(q('skins-refunded')?.textContent).toContain(
      'Гроші за «skin.test» повернуто, тож цього предмета більше немає серед твоїх',
    );
    act(() => q('skins-refunded-ok')?.click());
    expect(q('skins-refunded')).toBeNull();
    act(() => root.unmount());
    root = createRoot(host);
    await render(f);
    expect(q('skins-refunded')).toBeNull();
  });

  it('H2-M1/M2: «Купити» waits while the payment is in progress, then the screen refreshes itself', async () => {
    markPending({ checkoutId: ID, itemId: PAID, since: Date.now() });
    let status = 'open';
    const f = server({ status: () => status });
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    await render(f);
    const row = (): Element | null => host.querySelector(`[data-item="${PAID}"]`);
    expect(row()?.querySelector('[data-testid=skin-paying]')?.hasAttribute('disabled')).toBe(true);
    expect(row()?.querySelector('[data-testid=skin-buy]')).toBeNull();
    status = 'failed';
    await act(async () => vi.advanceTimersByTimeAsync(10_000));
    await settle();
    expect(localStorage.getItem(PENDING_CHECKOUT_KEY)).toBeNull();
    expect(row()?.querySelector('[data-testid=skin-buy]')).not.toBeNull();
  });
});
