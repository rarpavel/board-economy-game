/**
 * «Встановити гру» from the browser (spec §25 З800). Chrome, Edge and Samsung Internet offer it by
 * `beforeinstallprompt`: the page keeps the event and opens the browser's own dialog from its button, so no browser
 * banner comes up by itself during a match. iPhone and iPad have no such event: Safari gets the 2 steps instead.
 * Nothing in the installed game, in the app shells (ADR 0010) and in a messenger's browser.
 */
import { useSyncExternalStore } from 'react';
import { isNativeApp } from '../app/nativeApp.ts';
import { deviceStorage } from '../app/storage.ts';
import { isInAppBrowser } from '../onboarding/webview.ts';
import { ASKED_KEY, isStandalone, needsInstall } from './ask.ts';

/** Not in the DOM lib: only Chromium browsers have it. */
export interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
  readonly userChoice: Promise<{ readonly outcome: 'accepted' | 'dismissed' }>;
}

/** `prompt` = the browser's dialog is one tap away; `steps` = Safari on iPhone or iPad; null = nothing to offer. */
export type InstallWay = 'prompt' | 'steps' | null;

/** The hub card was answered on this device: it never comes back (Settings keep the button). */
export const INSTALL_ANSWERED_KEY = 'rl.installAnswered';

export const installAnswered = (): boolean =>
  deviceStorage().getItem(INSTALL_ANSWERED_KEY) !== null;
export const markInstallAnswered = (): void => deviceStorage().setItem(INSTALL_ANSWERED_KEY, '1');

/**
 * Safari itself: other iOS browsers put their own mark after or inside this tail (CriOS, FxiOS, EdgiOS, Ddg), and
 * their «Share» is elsewhere, so the steps would be wrong there.
 */
const SAFARI_TAIL = /\bVersion\/[\d.]+ (?:Mobile\/\w+ )?Safari\/[\d.]+$/;

let offered: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function setOffered(e: InstallPromptEvent | null): void {
  offered = e;
  for (const fn of listeners) fn();
}

/** Before the first render: the browser may send its event early, and only once. */
export function listenInstall(target: Window = window): void {
  target.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    // A copy at `/b/<build>/` (#72) only finishes a match on an old machine: no banner there and no offer either.
    if (import.meta.env.BASE_URL !== '/') return;
    setOffered(e as InstallPromptEvent);
  });
  // Installed from here or from the browser's own menu.
  target.addEventListener('appinstalled', () => {
    markInstallAnswered();
    setOffered(null);
  });
}

export function installWay(): InstallWay {
  const ua = navigator.userAgent;
  if (isNativeApp(ua) || isInAppBrowser(ua)) return null;
  const way =
    offered !== null
      ? 'prompt'
      : needsInstall(navigator, false) && SAFARI_TAIL.test(ua)
        ? 'steps'
        : null;
  return way !== null && isStandalone() ? null : way;
}

export function useInstallWay(): InstallWay {
  return useSyncExternalStore((fn) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, installWay);
}

/**
 * The hub card still has something to ask. On iPhone the push card on the results (`PushAsk`) shows the same steps:
 * once is enough.
 */
export const installWaits = (way: InstallWay): boolean =>
  way !== null &&
  !installAnswered() &&
  !(way === 'steps' && deviceStorage().getItem(ASKED_KEY) !== null);

/** The browser's dialog; call only from a tap. An event works once: the browser sends a new one if it will ask again. */
export async function promptInstall(): Promise<void> {
  const e = offered;
  if (e === null) return;
  setOffered(null);
  try {
    await e.prompt();
    await e.userChoice;
  } catch {
    // The browser refused to show it: its own menu still has «Install».
  }
}
