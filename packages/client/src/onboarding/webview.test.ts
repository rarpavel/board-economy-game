import { describe, expect, it } from 'vitest';
import { externalBrowserUrl, isInAppBrowser } from './webview.ts';

const UA = {
  instagram:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0.0',
  facebook:
    'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36 [FBAN/EMA;FBLC/en_US;FBAV/400.0]',
  telegram:
    'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121 Mobile Safari/537.36 Telegram-Android/10.6.2',
  viber:
    'Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119 Mobile Safari/537.36 Viber/21.0',
  tiktok:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_32.0 BytedanceWebview/d8a21c6',
  line: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/13.20.0',
  chrome:
    'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36',
  safari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:126.0) Gecko/20100101 Firefox/126.0',
};

describe('isInAppBrowser (D131)', () => {
  it.each(['instagram', 'facebook', 'telegram', 'viber', 'tiktok', 'line'] as const)(
    '%s is an in-app browser',
    (name) => expect(isInAppBrowser(UA[name])).toBe(true),
  );

  it.each(['chrome', 'safari', 'firefox'] as const)('%s is a real browser', (name) =>
    expect(isInAppBrowser(UA[name])).toBe(false),
  );
});

describe('externalBrowserUrl', () => {
  it('Android: an intent to the same page', () => {
    expect(externalBrowserUrl(UA.telegram, 'https://rollisle.example/r/ABC234?x=1')).toBe(
      'intent://rollisle.example/r/ABC234?x=1#Intent;scheme=https;end',
    );
  });

  it('iOS: none (copy the link instead)', () => {
    expect(externalBrowserUrl(UA.instagram, 'https://rollisle.example/')).toBeNull();
  });
});
