// @vitest-environment jsdom
/** Compat audit r3 L3 (З333): in an iPhone in-app browser «Відкрити в браузері» on the buy card copies the link. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { ShopApi } from '../net/shop.ts';
import { BuyCard } from './BuyCard.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const IPHONE_INSTAGRAM =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0.0';
const ANDROID_TELEGRAM =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121 Mobile Safari/537.36 Telegram-Android/10.6.2';

describe('BuyCard in an in-app browser', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function render(userAgent: string, go: (url: string) => void, clipboard?: Clipboard): void {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent);
    Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
    const f = vi.fn<typeof fetch>(async () => Response.error());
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
  }

  const button = (): HTMLButtonElement => {
    const found = host.querySelector<HTMLButtonElement>('.card-actions button');
    if (found === null) throw new Error('no in-app button');
    return found;
  };
  const status = () => host.querySelector('[data-testid="buy-copied"]')?.textContent ?? null;
  const flush = () => act(async () => await Promise.resolve());

  it('iPhone: copies the page link and says so', async () => {
    const writeText = vi.fn(async () => undefined);
    const go = vi.fn<(url: string) => void>();
    render(IPHONE_INSTAGRAM, go, { writeText } as unknown as Clipboard);
    expect(status()).toBeNull();
    act(() => button().click());
    await flush();
    expect(writeText).toHaveBeenCalledWith(location.href);
    expect(go).not.toHaveBeenCalled();
    expect(status()).not.toBeNull();
    expect(status()).not.toBe(location.href);
  });

  it('iPhone without a clipboard: shows the link to copy by hand', async () => {
    render(IPHONE_INSTAGRAM, vi.fn(), undefined);
    act(() => button().click());
    await flush();
    expect(status()).toBe(location.href);
  });

  it('iPhone with a refused clipboard: shows the link', async () => {
    const writeText = vi.fn(async () => Promise.reject(new Error('denied')));
    render(IPHONE_INSTAGRAM, vi.fn(), { writeText } as unknown as Clipboard);
    act(() => button().click());
    await flush();
    expect(status()).toBe(location.href);
  });

  it('Android: still opens the browser with an intent', () => {
    const go = vi.fn<(url: string) => void>();
    render(ANDROID_TELEGRAM, go, undefined);
    act(() => button().click());
    expect(go).toHaveBeenCalledWith(expect.stringMatching(/^intent:\/\//));
    expect(status()).toBeNull();
  });
});
