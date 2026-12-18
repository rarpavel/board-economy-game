/**
 * Supported browsers (issue 128 decision 3): last 2 major versions of Chrome, Edge, Firefox and Safari on desktop; Chrome
 * and Samsung Internet on Android 10+; Safari on iOS/iPadOS 16.4+. Messenger in-app browsers are best effort (D131)
 * and get their own «Відкрити в браузері» path, not this banner.
 *
 * «Last 2» moves every month, so the banner does not chase it: it shows only below the floor the build targets
 * (BUILD_TARGET below), where features the game relies on may be missing. Versions are major × 100 +
 * minor, integers only.
 */

export type BrowserFamily = 'chrome' | 'edge' | 'firefox' | 'samsung' | 'safari' | 'ios';

export interface BrowserInfo {
  readonly family: BrowserFamily;
  readonly version: number;
  /** Android major version, when on Android. */
  readonly android: number | null;
}

/**
 * The oldest version the build is compiled for (vite.config.ts takes BUILD_TARGET from here, so the two cannot
 * drift); below it the banner shows. These are Vite's «baseline widely available» floors; Samsung Internet 22 runs
 * Chromium 111.
 */
export const BROWSER_FLOOR: Readonly<Record<BrowserFamily, number>> = {
  chrome: 11100,
  edge: 11100,
  firefox: 11400,
  samsung: 2200,
  safari: 1604,
  ios: 1604,
};

const asTarget = (v: number): string =>
  v % 100 === 0 ? `${v / 100}` : `${Math.floor(v / 100)}.${v % 100}`;

/** Build targets for Vite (`build.target`); Samsung Internet is covered by its Chromium floor. */
export const BUILD_TARGET: readonly string[] = [
  `chrome${asTarget(BROWSER_FLOOR.chrome)}`,
  `edge${asTarget(BROWSER_FLOOR.edge)}`,
  `firefox${asTarget(BROWSER_FLOOR.firefox)}`,
  `safari${asTarget(BROWSER_FLOOR.safari)}`,
  `ios${asTarget(BROWSER_FLOOR.ios)}`,
];
export const ANDROID_FLOOR = 10;

const IN_APP = /FBAN|FBAV|Instagram|Line\/|Telegram|WhatsApp|Viber|MicroMessenger|; wv\)/;

const v = (major: string | undefined, minor?: string): number =>
  Number(major ?? 0) * 100 + Number(minor ?? 0);

/** null = unknown or an in-app browser: no verdict, no banner. */
export function parseBrowser(ua: string): BrowserInfo | null {
  if (IN_APP.test(ua)) return null;
  const androidM = /Android (\d+)/.exec(ua);
  const android = androidM === null ? null : Number(androidM[1]);
  // Every browser on iOS is WebKit: the iOS version decides.
  const ios = /\b(?:iPhone|iPad|iPod)\b.*? OS (\d+)_(\d+)/.exec(ua);
  if (ios !== null) return { family: 'ios', version: v(ios[1], ios[2]), android: null };
  let m = /SamsungBrowser\/(\d+)\.(\d+)/.exec(ua);
  if (m !== null) return { family: 'samsung', version: v(m[1], m[2]), android };
  m = /Edg(?:A)?\/(\d+)/.exec(ua);
  if (m !== null) return { family: 'edge', version: v(m[1]), android };
  m = /Firefox\/(\d+)/.exec(ua);
  if (m !== null) return { family: 'firefox', version: v(m[1]), android };
  m = /(?:Chrome|Chromium)\/(\d+)/.exec(ua);
  if (m !== null) return { family: 'chrome', version: v(m[1]), android };
  // Desktop Safari, and iPadOS that presents itself as a Mac.
  m = /Version\/(\d+)\.(\d+).*Safari\//.exec(ua);
  if (m !== null) return { family: 'safari', version: v(m[1], m[2]), android };
  return null;
}

/** True only when the browser is known and below the supported floor. */
export function isOutdated(ua: string): boolean {
  const b = parseBrowser(ua);
  if (b === null) return false;
  if (b.android !== null && b.android < ANDROID_FLOOR) return true;
  return b.version < BROWSER_FLOOR[b.family];
}
