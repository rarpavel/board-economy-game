// @vitest-environment jsdom
/** Spec §25 З920: the theme is light until chosen, kept on the device, and set before the first paint. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { color } from '../design/tokens.ts';
import {
  applyTheme,
  setTheme,
  themeChoicesHere,
  THEME_KEY,
  themeChoice,
  themeIsDark,
  useThemeIsDark,
} from './theme.ts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const html = readFileSync(resolve(import.meta.dirname, '../../index.html'), 'utf8');
const boot = /<script data-theme-boot>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
const root = document.documentElement;

let systemDark = false;
let onSystem: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  delete root.dataset['theme'];
  systemDark = false;
  onSystem = null;
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query === '(prefers-color-scheme: dark)' && systemDark;
    },
    addEventListener: (_: string, fn: () => void) => (onSystem = fn),
    removeEventListener: () => (onSystem = null),
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('theme', () => {
  it('is light without a choice, also on a dark system, and for an unknown value', () => {
    systemDark = true;
    expect([themeChoice(), themeIsDark()]).toEqual(['light', false]);
    localStorage.setItem(THEME_KEY, 'sepia');
    expect([themeChoice(), themeIsDark()]).toEqual(['light', false]);
  });

  it('marks the page and the browser bar, and takes the mark off again', () => {
    document.head.innerHTML = '<meta name="theme-color" content="" />';
    const bar = (): string | null | undefined =>
      document.querySelector('meta[name="theme-color"]')?.getAttribute('content');
    applyTheme(true);
    expect([root.dataset['theme'], bar()]).toEqual(['dark', color('espresso')]);
    applyTheme(false);
    expect([root.dataset['theme'], bar()]).toEqual([undefined, color('clay')]);
  });

  it('in a phone shell the status bar follows, and the system is not offered', () => {
    expect(themeChoicesHere()).toEqual(['light', 'dark', 'system']);
    const nativePromise = vi.fn(() => Promise.reject(new Error('old shell')));
    vi.stubGlobal('Capacitor', { nativePromise });
    applyTheme(true);
    applyTheme(false);
    expect(nativePromise.mock.calls).toEqual([
      ['SystemBars', 'setStyle', { style: 'DARK' }],
      ['SystemBars', 'setStyle', { style: 'LIGHT' }],
    ]);
    expect(themeChoicesHere()).toEqual(['light', 'dark']);
  });

  it('follows the choice, the system and another tab while the page is open', () => {
    const host = createRoot(document.createElement('div'));
    let dark: boolean | null = null;
    function Probe() {
      dark = useThemeIsDark();
      return null;
    }
    act(() => host.render(<Probe />));
    expect(dark).toBe(false);
    act(() => setTheme('dark'));
    expect(dark).toBe(true);
    act(() => setTheme('system'));
    expect(dark).toBe(false);
    systemDark = true;
    act(() => onSystem?.());
    expect(dark).toBe(true);
    localStorage.setItem(THEME_KEY, 'light');
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: THEME_KEY })));
    expect(dark).toBe(false);
    act(() => host.unmount());
    expect(onSystem).toBeNull();
  });

  it.each([
    [null, true, undefined],
    ['light', true, undefined],
    ['dark', false, 'dark'],
    ['system', true, 'dark'],
    ['system', false, undefined],
  ])('index.html agrees before the first paint: %s, system dark %s', (stored, system, theme) => {
    if (stored !== null) localStorage.setItem(THEME_KEY, stored);
    systemDark = system;
    new Function(boot)();
    expect(root.dataset['theme']).toBe(theme);
    expect(themeIsDark()).toBe(theme === 'dark');
  });

  it('index.html paints the dark page with the token of the app', () => {
    const page = /html\[data-theme='dark'\] body \{\s*background: (#[0-9a-f]{6})/.exec(html)?.[1];
    const tokens = readFileSync(resolve(import.meta.dirname, '../design/tokens.css'), 'utf8');
    expect(page).toBeDefined();
    expect(tokens.split("[data-theme='dark']")[1]).toContain(`--surface-0: ${page};`);
  });
});
