/** Compat audit r3 L4 (З333): Threads and a bare Android WebView are in-app browsers too. */
import { describe, expect, it } from 'vitest';
import { externalBrowserUrl, isInAppBrowser } from './webview.ts';

describe('isInAppBrowser, more in-app browsers', () => {
  it('Threads (Barcelona) on iPhone', () => {
    expect(
      isInAppBrowser(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Barcelona 315.0.0.29.109',
      ),
    ).toBe(true);
  });

  it('any Android WebView (`; wv)`)', () => {
    expect(
      isInAppBrowser(
        'Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe(true);
  });

  it('Chrome on Android is not', () => {
    expect(
      isInAppBrowser(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
      ),
    ).toBe(false);
  });
});

describe('externalBrowserUrl for a bare WebView', () => {
  const href = 'https://rollisle.example/r/ABC234';
  it('an unknown app may not handle intent: the link is copied instead', () => {
    expect(
      externalBrowserUrl(
        'Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TQ3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36',
        href,
      ),
    ).toBeNull();
  });

  it('a known app in a WebView still gets the intent', () => {
    expect(
      externalBrowserUrl(
        'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/121 Mobile Safari/537.36 Telegram-Android/10.6.2',
        href,
      ),
    ).toBe('intent://rollisle.example/r/ABC234#Intent;scheme=https;end');
  });
});
