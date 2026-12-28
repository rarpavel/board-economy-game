/**
 * Messenger in-app browsers (#94 decision 6, D131, C3): best-effort detection by user agent. A match there can lose
 * its session when the messenger closes the view, so the player is offered the real browser first; «Продовжити тут»
 * always works.
 */

import { isNativeApp } from '../app/nativeApp.ts';

/** Markers of in-app browsers, one per app. */
const IN_APP: readonly RegExp[] = [
  /\bInstagram\b/i,
  /\bFBAN\/|\bFBAV\//, // Facebook and Messenger
  /\bTelegram\b/i,
  /\bViber\b/i,
  /\b(?:TikTok|musical_ly|BytedanceWebview)\b/i,
  /\bLine\//,
  // Compat audit r3 L4 (З333): Threads.
  /\bBarcelona\b/,
];

/**
 * Compat audit r3 L4 (З333): any Android WebView an app opens (`; wv)` in its user agent). An unknown app may not
 * handle an `intent:` link, so for this match alone the link is copied instead.
 */
const ANY_WEBVIEW = /;\s*wv\)/;

const knownApp = (userAgent: string): boolean => IN_APP.some((re) => re.test(userAgent));

export function isInAppBrowser(userAgent: string): boolean {
  // Our own Android app is a WebView too (ADR 0010); it keeps its session, so nobody is sent out of it.
  if (isNativeApp(userAgent)) return false;
  return knownApp(userAgent) || ANY_WEBVIEW.test(userAgent);
}

/** Android opens the same page in the default browser through an intent; elsewhere there is no such link. */
export function externalBrowserUrl(userAgent: string, href: string): string | null {
  if (!/\bAndroid\b/i.test(userAgent)) return null;
  if (ANY_WEBVIEW.test(userAgent) && !knownApp(userAgent)) return null;
  const url = new URL(href);
  const scheme = url.protocol.replace(':', '');
  return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${scheme};end`;
}
