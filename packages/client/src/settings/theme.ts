/**
 * «Тема» (spec §25 З920): light, dark or as the system, kept on the device; light until the player chooses. The dark
 * values are tokens (`dark` in design/tokens.json) under `data-theme="dark"` on `<html>`; the board and its art keep
 * their own colours. index.html reads the same key before the first paint, so keep the two in step.
 */
import { useSyncExternalStore } from 'react';
import { deviceStorage } from '../app/storage.ts';
import { color } from '../design/tokens.ts';

export const THEME_KEY = 'rl.theme';
export const THEME_CHOICES = ['light', 'dark', 'system'] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

const listeners = new Set<() => void>();

export function themeChoice(storage: Pick<Storage, 'getItem'> = deviceStorage()): ThemeChoice {
  const raw = storage.getItem(THEME_KEY);
  return THEME_CHOICES.find((c) => c === raw) ?? 'light';
}

/** Null where the page cannot ask the system (tests without a browser). */
const systemDark = (): MediaQueryList | null =>
  window.matchMedia?.('(prefers-color-scheme: dark)') ?? null;

export function themeIsDark(): boolean {
  const choice = themeChoice();
  return choice === 'dark' || (choice === 'system' && (systemDark()?.matches ?? false));
}

/** What the Capacitor shells (apps/mobile, apps/ios) put on the page; nothing in a browser or on the desktop. */
interface PhoneShell {
  readonly nativePromise?: (plugin: string, method: string, options: object) => Promise<unknown>;
}
const phoneShell = (): PhoneShell | undefined =>
  (globalThis as { Capacitor?: PhoneShell }).Capacitor;

/**
 * A phone shell that follows the theme defines this (shell.js of apps/mobile and apps/ios): it keeps the choice for its
 * next start, so the launch and the empty window have the right colour, and gives the page the system's own theme.
 */
const shellTheme = (): ((choice: ThemeChoice) => void) | undefined =>
  (globalThis as { rollisleTheme?: (choice: ThemeChoice) => void }).rollisleTheme;

/** In an older phone shell, built light, the system always answers «light»: not offered there. */
export function themeChoicesHere(): readonly ThemeChoice[] {
  return phoneShell() === undefined || shellTheme() !== undefined
    ? THEME_CHOICES
    : ['light', 'dark'];
}

/** For a shell installed over an older one: it learns the choice made before it could keep one. */
export function tellShell(): void {
  shellTheme()?.(themeChoice());
}

/** Puts the theme on `<html>` and the browser's own bar: clay in the light theme, espresso in the dark one. */
export function applyTheme(dark: boolean, doc: Document = document): void {
  if (dark) doc.documentElement.dataset['theme'] = 'dark';
  else delete doc.documentElement.dataset['theme'];
  doc
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', color(dark ? 'espresso' : 'clay'));
  // The phone's clock and battery are drawn over the page: «DARK» is light icons for a dark page.
  void phoneShell()
    ?.nativePromise?.('SystemBars', 'setStyle', { style: dark ? 'DARK' : 'LIGHT' })
    .catch(() => undefined);
}

export function setTheme(choice: ThemeChoice): void {
  deviceStorage().setItem(THEME_KEY, choice);
  for (const l of listeners) l();
  tellShell();
}

/** Called on a change in this tab, in another one (`storage`) and of the system's own theme. */
function subscribe(listener: () => void): () => void {
  const onStorage = (e: StorageEvent): void => {
    if (e.key === THEME_KEY || e.key === null) listener();
  };
  const system = systemDark();
  listeners.add(listener);
  window.addEventListener('storage', onStorage);
  system?.addEventListener?.('change', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
    system?.removeEventListener?.('change', listener);
  };
}

export function useThemeChoice(): ThemeChoice {
  return useSyncExternalStore(subscribe, () => themeChoice());
}

export function useThemeIsDark(): boolean {
  return useSyncExternalStore(subscribe, themeIsDark);
}
