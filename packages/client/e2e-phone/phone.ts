/**
 * A virtual Android phone with Chrome from Google Play: what a person does outside the page (adb, the system's own
 * screens) and the page itself. A page is attached to only for as long as a step needs it: with DevTools on it, Chrome
 * may keep a page awake that a phone would let sleep.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { API, SITE } from './addresses.ts';

export const CHROME = 'com.android.chrome';
const DEVTOOLS_PORT = 9333;
const shots = join(import.meta.dirname, '..', 'test-results', 'phone');
mkdirSync(shots, { recursive: true });

export const adb = (...args: string[]): Buffer =>
  execFileSync('adb', args, { maxBuffer: 64 * 1024 * 1024 });
export const sh = (cmd: string): string => adb('shell', cmd).toString();
export const settle = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

let shotNo = 0;
export function shot(name: string): void {
  shotNo += 1;
  const file = `${String(shotNo).padStart(2, '0')}-${name}.png`;
  writeFileSync(join(shots, file), adb('exec-out', 'screencap', '-p'));
}
export const keep = (name: string, text: string | Buffer): void =>
  writeFileSync(join(shots, name), text);

export function check(ok: boolean, what: string): void {
  if (!ok) throw new Error(`FAILED: ${what}`);
  console.log(`ok: ${what}`);
}

/** Polls, because the phone changes outside the page. */
export async function until(
  probe: () => boolean | Promise<boolean>,
  what: string,
  ms = 30_000,
): Promise<void> {
  const from = Date.now();
  while (Date.now() - from < ms) {
    if (await probe()) {
      console.log(`ok: ${what} (${((Date.now() - from) / 1000).toFixed(1)} s)`);
      return;
    }
    await settle(500);
  }
  throw new Error(`FAILED: ${what}`);
}

/** A fresh Chrome that can reach the stand; its own first-run screens are off, the site's questions are not. */
export function preparePhone(): void {
  for (const url of [SITE, API]) {
    const port = new URL(url).port;
    adb('reverse', `tcp:${port}`, `tcp:${port}`);
  }
  sh(`am force-stop ${CHROME}; pm clear ${CHROME}`);
  sh(`echo '_ --disable-fre --no-first-run' > /data/local/tmp/chrome-command-line`);
  sh(`am set-debug-app --persistent ${CHROME}`);
  adb('forward', `tcp:${DEVTOOLS_PORT}`, 'localabstract:chrome_devtools_remote');
  // Quiet hours (22:00–09:00) drop a push, so it is the middle of the day where this phone is. The server takes Kyiv's
  // time until the game tells it the phone's, so run it in Kyiv's daytime too.
  sh(`cmd alarm set-timezone ${middayZone(new Date())}`);
  sh('settings put system screen_off_timeout 600000');
  sh('svc power stayon false');
  awake();
}

/** The `Etc` zone where it is 14 o'clock now (its sign is reversed: `Etc/GMT-3` is three hours ahead). */
export function middayZone(now: Date): string {
  const ahead = ((14 - now.getUTCHours() + 36) % 24) - 12;
  return ahead === 0 ? 'Etc/UTC' : `Etc/GMT${ahead > 0 ? '-' : '+'}${Math.abs(ahead)}`;
}

export function awake(): void {
  sh('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard');
}
export const screenOn = (): boolean => /mWakefulness=Awake/.test(sh('dumpsys power'));
export const inFront = (): string =>
  /topResumedActivity=ActivityRecord\{\S+ \S+ ([^/\s]+)/.exec(
    sh('dumpsys activity activities'),
  )?.[1] ?? '';

export async function home(): Promise<void> {
  sh('input keyevent KEYCODE_HOME');
  await until(() => /launcher/i.test(inFront()), 'the phone shows its home screen');
}

/** A link tapped in another app. */
export function openLink(url: string): void {
  sh(`am start -W -a android.intent.action.VIEW -d '${url}' ${CHROME}`);
}

interface Node {
  readonly label: string;
  readonly x: number;
  readonly y: number;
}

/** What the system's accessibility tree shows now: every text or description with its middle. */
function onScreen(): Node[] {
  let xml: string;
  try {
    xml = adb('exec-out', 'uiautomator dump /dev/tty 2>/dev/null').toString();
  } catch {
    return [];
  }
  return [...xml.matchAll(/<node [^>]*>/g)].flatMap(([tag]) => {
    const attr = (name: string): string => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1] ?? '';
    const b = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(attr('bounds'))?.slice(1).map(Number) ?? [];
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = b;
    const label = attr('text') || attr('content-desc');
    return label === '' ? [] : [{ label, x: (x1 + x2) / 2, y: (y1 + y2) / 2 }];
  });
}
export const labels = (): string[] => onScreen().map((n) => n.label);

/** Touches what the system shows under this name; false when it is not there in time. */
export async function touch(name: RegExp, ms = 20_000): Promise<boolean> {
  const from = Date.now();
  while (Date.now() - from < ms) {
    const node = onScreen().find((n) => name.test(n.label));
    if (node !== undefined) {
      sh(`input tap ${Math.round(node.x)} ${Math.round(node.y)}`);
      console.log(`touched «${node.label}»`);
      return true;
    }
    await settle(500);
  }
  return false;
}

/** The game's page in Chrome or in the installed game; the newest one that is in front. */
export async function withPage<T>(step: (page: Page) => Promise<T>, ms = 60_000): Promise<T> {
  const from = Date.now();
  for (;;) {
    const browser = await chromium
      .connectOverCDP(`http://127.0.0.1:${DEVTOOLS_PORT}`, { noDefaults: true, timeout: 15_000 })
      .catch((e: unknown) => {
        if (Date.now() - from > ms) throw e;
        return null;
      });
    if (browser !== null) {
      try {
        const pages = browser.contexts().flatMap((c) => c.pages());
        for (const page of pages) {
          if (!page.url().startsWith(SITE)) continue;
          const seen = await Promise.race([
            page.evaluate(() => document.visibilityState).catch(() => 'gone'),
            settle(3_000).then(() => 'asleep'),
          ]);
          if (seen !== 'visible') continue;
          page.setDefaultTimeout(45_000);
          return await step(page);
        }
      } finally {
        await browser.close();
      }
    }
    if (Date.now() - from > ms) throw new Error('FAILED: no page of the game on the phone');
    await settle(1_000);
  }
}

/** Notices of Chrome and of the installed game that the system holds now, as text. */
export const notices = (): string =>
  sh('dumpsys notification --noredact')
    .split('NotificationRecord(')
    .slice(1)
    .filter((r) => /^\S+ pkg=(com\.android\.chrome|org\.chromium\.webapk\S*)/.test(r))
    .map((r) => r.slice(0, 6_000))
    .join('\n----\n');

export async function openShade(): Promise<void> {
  sh('cmd statusbar expand-notifications');
  await settle(2_000);
}

export function keepEvidence(): void {
  keep('logcat.txt', adb('logcat', '-b', 'main,system,crash,events', '-d'));
  keep('notifications.txt', sh('dumpsys notification --noredact'));
  keep('screen.txt', labels().join('\n'));
}
