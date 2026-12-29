/**
 * The apps installed from a file (Mac, Windows, Android; ADR 0010) do not update themselves: the page inside is always
 * the current game, the app around it is not. Spec §25 З760, З761.
 */
import { BROWSER_FLOOR, isOutdated } from './browser-support.ts';
import { isNativeApp, isStoreApp } from './nativeApp.ts';

/** The files players can download now. Versions as in the apps' own build files. */
export interface AppFiles {
  /** Where to get them. Not on the game's own origin: the Android app would open it inside itself. */
  readonly page: string;
  readonly android: string;
  readonly mac: string;
  readonly windows: string;
}

/**
 * null = there is no public place to download the apps, so nobody is told about a newer one. Raise a version here only
 * after its file is on the page (docs/ops/apps.md).
 */
export const APP_FILES: AppFiles | null = null;

type Version = readonly [number, number, number];

function versionIn(text: string, pattern: RegExp): Version | null {
  const m = pattern.exec(text);
  return m === null ? null : [Number(m[1]), Number(m[2]), Number(m[3])];
}

function isBelow(a: Version, b: Version): boolean {
  for (const i of [0, 1, 2] as const) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

/** The page with a newer file for this app; null = nothing newer, not an app, or a store updates it. */
export function newerAppPage(userAgent: string, files: AppFiles | null = APP_FILES): string | null {
  if (files === null || !isNativeApp(userAgent) || isStoreApp(userAgent)) return null;
  const latest = /Android/.test(userAgent)
    ? files.android
    : /Macintosh/.test(userAgent)
      ? files.mac
      : /Windows/.test(userAgent)
        ? files.windows
        : null;
  const newest = latest === null ? null : versionIn(latest, /^(\d+)\.(\d+)\.(\d+)$/);
  if (newest === null) return null;
  // Electron names the app itself, Android since 0.5.0 (ShellPlugin.java): without a name it is older than that.
  const mine = versionIn(userAgent, /\bRollisle\/(\d+)\.(\d+)\.(\d+)/) ?? [0, 0, 0];
  return isBelow(mine, newest) ? files.page : null;
}

/**
 * The app's own browser engine is below what the game is built for, the one way an old app stops working with the live
 * site. «Update the browser» (isOutdated) is no advice there.
 */
export function isAppTooOld(userAgent: string): boolean {
  if (!isNativeApp(userAgent)) return false;
  const chrome = /\bChrome\/(\d+)/.exec(userAgent);
  return chrome === null ? isOutdated(userAgent) : Number(chrome[1]) * 100 < BROWSER_FLOOR.chrome;
}
