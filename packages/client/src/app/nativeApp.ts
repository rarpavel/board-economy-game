/**
 * The app shells (apps/mobile, apps/desktop; ADR 0010) open this same site and add `RollisleApp/<version>` to the
 * user agent. Two things differ there: the shell is not a messenger's browser, although Android names both a WebView
 * (`; wv)`), and Google refuses its sign-in inside an embedded view, so it runs in the system browser
 * (`hasAppSignIn`); a shell that cannot take the player back from there offers the email code and the session code.
 */
export function isNativeApp(userAgent: string): boolean {
  return /\bRollisleApp\/\d/.test(userAgent);
}

/**
 * A build for an app store (Google Play; З850) also adds `RollisleStore/<version>`. The stores forbid selling digital
 * goods past their own billing, so nothing for sale is shown there. The APK sent as a file has no such mark.
 */
export function isStoreApp(userAgent: string): boolean {
  return /\bRollisleStore\/\d/.test(userAgent);
}

/** Shells from 1.1 on take the player back from the system browser after Google (net/appSocial.ts). */
export function hasAppSignIn(userAgent: string): boolean {
  const v = /\bRollisleApp\/(\d+)(?:\.(\d+))?/.exec(userAgent);
  if (v === null) return false;
  const major = Number(v[1]);
  return major > 1 || (major === 1 && Number(v[2] ?? 0) >= 1);
}
