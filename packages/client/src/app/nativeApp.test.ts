import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isInAppBrowser } from '../onboarding/webview.ts';
import { isNativeApp } from './nativeApp.ts';

const WEBVIEW =
  'Mozilla/5.0 (Linux; Android 15; Pixel 8 Build/AP4A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36';

describe('isNativeApp (ADR 0010)', () => {
  it('knows the shells by their mark only', () => {
    expect(isNativeApp(`${WEBVIEW} RollisleApp/1`)).toBe(true);
    expect(isNativeApp(`${MAC} RollisleApp/1`)).toBe(true);
    expect(isNativeApp(WEBVIEW)).toBe(false);
    expect(isNativeApp(MAC)).toBe(false);
  });

  it('the Android shell is not asked to open the game in a browser; another WebView still is', () => {
    expect(isInAppBrowser(`${WEBVIEW} RollisleApp/1`)).toBe(false);
    expect(isInAppBrowser(WEBVIEW)).toBe(true);
  });
});

describe('Android App Links', () => {
  it('assetlinks.json names the app and one signing certificate', () => {
    const file = new URL('../../public/.well-known/assetlinks.json', import.meta.url);
    const links = JSON.parse(readFileSync(file, 'utf8')) as readonly {
      relation: readonly string[];
      target: { namespace: string; package_name: string; sha256_cert_fingerprints: string[] };
    }[];
    expect(links).toHaveLength(1);
    expect(links[0]?.relation).toEqual(['delegate_permission/common.handle_all_urls']);
    expect(links[0]?.target.package_name).toBe('com.ralevio.rollisle');
    for (const f of links[0]?.target.sha256_cert_fingerprints ?? [])
      expect(f).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });
});
