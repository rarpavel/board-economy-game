/**
 * The app shells (apps/mobile, apps/desktop; ADR 0010) open this same site and add `RollisleApp/<version>` to the
 * user agent. Two things differ there: the shell is not a messenger's browser, although Android names both a WebView
 * (`; wv)`), and Google refuses its sign-in inside an embedded view, so the shell offers the email code and the
 * session code instead of a button that cannot work.
 */
export function isNativeApp(userAgent: string): boolean {
  return /\bRollisleApp\/\d/.test(userAgent);
}
