// @vitest-environment jsdom
/** З850: a build for an app store shows nothing for sale; the browser and the APK sent as a file stay as they were. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isNativeApp, isStoreApp } from '../app/nativeApp.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { Skins } from '../screens/Skins.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const APP = 'Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) Chrome/146.0.0.0 RollisleApp/1.1';
const STORE = `${APP} RollisleStore/1`;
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
  vi.restoreAllMocks();
});

const server = (owned: readonly string[], priced = true) =>
  vi.fn<typeof fetch>(async (url) => {
    const u = String(url);
    if (u.endsWith('/api/config')) return Response.json({ shopEnabled: true });
    if (u.includes('/api/shop/prices'))
      return Response.json({
        prices: priced ? { t1: { amountMinor: 9900, currency: 'UAH' } } : {},
        items: { [PAID]: 't1' },
        waiverRequired: false,
      });
    if (u.endsWith('/api/me')) return Response.json({ policy: { purchaseAllowed: true } });
    if (u.endsWith('/api/items')) return Response.json({ owned, wanted: [] });
    return Response.json({ appearance: {}, owned });
  });

async function render(userAgent: string, fetchFn: typeof fetch): Promise<void> {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
  act(() =>
    root.render(
      <I18nProvider locale="uk">
        <Skins onBack={() => {}} onTry={() => {}} fetchFn={fetchFn} packs={PACKS} />
      </I18nProvider>,
    ),
  );
  for (let i = 0; i < 8; i += 1) await act(() => new Promise((r) => setTimeout(r, 0)));
}
const row = (id: string) => host.querySelector(`[data-item="${id}"]`);

describe('a build for an app store', () => {
  it('is known by its own mark', () => {
    expect(isStoreApp(STORE)).toBe(true);
    expect(isNativeApp(STORE)).toBe(true);
    expect(isStoreApp(APP)).toBe(false);
  });

  it.each([true, false])('lists no item for sale (prices loaded: %s)', async (priced) => {
    await render(STORE, server([], priced));
    expect(row('skin.ua')).not.toBeNull();
    expect(row(PAID)).toBeNull();
    expect(host.querySelector('[data-testid=skin-buy], [data-testid=skin-try]')).toBeNull();
    expect(host.textContent).not.toMatch(/99|₴|UAH|Купити/);
  });

  it('still has what the player bought elsewhere', async () => {
    await render(STORE, server([PAID]));
    expect(row(PAID)?.querySelector('[data-testid=skin-pick]')).not.toBeNull();
  });

  it('the APK sent as a file sells as before', async () => {
    await render(APP, server([]));
    expect(row(PAID)?.querySelector('[data-testid=skin-buy]')).not.toBeNull();
  });
});
