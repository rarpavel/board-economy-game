/**
 * Messenger in-app browsers (#94 decision 6, D131, C3): best-effort detection by user agent. A match there can lose
 * its session when the messenger closes the view, so the player is offered the real browser first; «Продовжити тут»
 * always works.
 */

/** Markers of in-app browsers, one per app. */
const IN_APP: readonly RegExp[] = [
  /\bInstagram\b/i,
  /\bFBAN\/|\bFBAV\//, // Facebook and Messenger
  /\bTelegram\b/i,
  /\bViber\b/i,
  /\b(?:TikTok|musical_ly|BytedanceWebview)\b/i,
  /\bLine\//,
];

export function isInAppBrowser(userAgent: string): boolean {
  return IN_APP.some((re) => re.test(userAgent));
}

/** Android opens the same page in the default browser through an intent; elsewhere there is no such link. */
export function externalBrowserUrl(userAgent: string, href: string): string | null {
  if (!/\bAndroid\b/i.test(userAgent)) return null;
  const url = new URL(href);
  const scheme = url.protocol.replace(':', '');
  return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${scheme};end`;
}
