// @vitest-environment jsdom
/** Spec §25 З760, З761: an app from a file hears of a newer one; an app too old for the game says what to do. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { createTranslator } from '../i18n/i18n.ts';
import { AppUpdateSetting } from '../settings/AppUpdateSetting.tsx';
import { APP_FILES, isAppTooOld, newerAppPage, type AppFiles } from './appUpdate.ts';
import { BROWSER_FLOOR } from './browser-support.ts';
import { OldBrowserBanner } from './OldBrowserBanner.tsx';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PAGE = 'https://example.test/apps';
const FILES: AppFiles = { page: PAGE, android: '0.10.0', mac: '0.3.0', windows: '0.4.0' };

const engine = 'AppleWebKit/537.36 (KHTML, like Gecko)';
const desktop = (os: string, version: string, chrome = 156): string =>
  `Mozilla/5.0 (${os}) ${engine} Rollisle/${version} Chrome/${chrome}.0.0.0 Electron/45.8.2 Safari/537.36 RollisleApp/1.1`;
const mac = (version: string, chrome?: number): string =>
  desktop('Macintosh; Intel Mac OS X 10_15_7', version, chrome);
const windows = (version: string): string => desktop('Windows NT 10.0; Win64; x64', version);
const android = (marks: string, chrome = 146): string =>
  `Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) ${engine} Version/4.0 Chrome/${chrome}.0.0.0 Mobile Safari/537.36 RollisleApp/1.1${marks}`;
const BROWSER = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${engine} Chrome/100.0.0.0 Safari/537.36`;

describe('newerAppPage', () => {
  it('names the page for an older app of each system, comparing numbers and not text', () => {
    for (const ua of [mac('0.2.0'), windows('0.3.9'), android(' Rollisle/0.9.0')])
      expect(newerAppPage(ua, FILES)).toBe(PAGE);
  });

  it('takes an Android app that does not name its version for an old one', () => {
    expect(newerAppPage(android(''), FILES)).toBe(PAGE);
  });

  it('is silent for the same or a newer app', () => {
    for (const ua of [mac('0.3.0'), mac('1.0.0'), windows('0.4.0'), android(' Rollisle/0.10.0')])
      expect(newerAppPage(ua, FILES)).toBeNull();
  });

  it('is silent in a browser and in a store build', () => {
    expect(newerAppPage(BROWSER, FILES)).toBeNull();
    expect(newerAppPage(android(' Rollisle/0.5.0 RollisleStore/1'), FILES)).toBeNull();
  });

  it('is silent while there is nowhere to download from', () => {
    expect(newerAppPage(mac('0.0.1'), null)).toBeNull();
  });

  it('the page is not on the game’s own origin, which the Android app opens inside itself', () => {
    const files: AppFiles | null = APP_FILES;
    expect((files as AppFiles | null)?.page ?? '').not.toContain('//play.rollisle.com');
  });
});

describe('the iPhone app (ADR 0011), which the App Store updates', () => {
  const config = JSON.parse(
    readFileSync(
      resolve(import.meta.dirname, '../../../../apps/ios/capacitor.config.json'),
      'utf8',
    ),
  ) as { appendUserAgent: string };
  const webkit = 'AppleWebKit/605.1.15 (KHTML, like Gecko)';

  it.each([
    `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) ${webkit} Mobile/15E148`,
    `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${webkit}`, // iPad
  ])('hears of no file and is not called old: %s', (ua) => {
    const app = `${ua} ${config.appendUserAgent}`;
    expect(newerAppPage(app, FILES)).toBeNull();
    expect(isAppTooOld(app)).toBe(false);
  });
});

describe('isAppTooOld', () => {
  it('goes by the engine of the app, below the floor of the build', () => {
    expect(isAppTooOld(mac('0.2.0', 110))).toBe(true);
    expect(isAppTooOld(android('', 110))).toBe(true);
    expect(isAppTooOld(mac('0.2.0', 111))).toBe(false);
    expect(isAppTooOld(android('', 111))).toBe(false);
    expect(isAppTooOld(BROWSER)).toBe(false);
  });
});

describe('on the screen', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    localStorage.clear();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.restoreAllMocks();
  });
  const show = (node: ReactNode): void =>
    act(() => root.render(<I18nProvider locale="uk">{node}</I18nProvider>));

  it('Settings links to the page, outside the app', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(mac('0.2.0'));
    show(<AppUpdateSetting files={FILES} />);
    const link = host.querySelector('a');
    expect(link?.textContent).toContain('Є новіша версія застосунку');
    expect(link?.href).toBe(PAGE);
    expect(link?.target).toBe('_blank');
    show(<AppUpdateSetting files={null} />);
    expect(host.textContent).toBe('');
  });

  it('a too old app speaks of the app, and again at the next launch', () => {
    const ua = mac('0.2.0', 100);
    show(<OldBrowserBanner userAgent={ua} />);
    expect(host.textContent).toContain('Цей застосунок застарів');
    act(() => host.querySelector('button')?.click());
    expect(host.textContent).toBe('');
    show(<OldBrowserBanner userAgent={ua} key="next launch" />);
    expect(host.textContent).toContain('Цей застосунок застарів');
  });

  it.each([
    [110, 'Цей застосунок застарів'],
    [111, 'Щось зламалось'],
  ])('the splash of an app on Chrome %i that did not start: %s', (chrome, said) => {
    const html = readFileSync(resolve(import.meta.dirname, '../../index.html'), 'utf8');
    for (const locale of ['uk', 'en'] as const)
      expect(html).toContain(createTranslator(locale)('ui.appOld.text'));
    expect(html).toContain(`APP_CHROME_FLOOR = ${BROWSER_FLOOR.chrome / 100};`);
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(mac('0.2.0', chrome));
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['uk-UA']);
    vi.useFakeTimers();
    host.innerHTML = '<div class="boot"></div>';
    const add = vi.spyOn(window, 'addEventListener');
    new Function(/<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '')();
    window.dispatchEvent(new ErrorEvent('error', { error: new SyntaxError('x') }));
    expect(host.textContent).toContain(said);
    for (const [type, fn, opts] of add.mock.calls) window.removeEventListener(type, fn, opts);
    vi.useRealTimers();
  });
});
