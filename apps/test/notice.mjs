/* global window, Notification */
/**
 * «Твій хід» in the desktop shell (spec §25 З680), up to the match itself: the site may show notifications, the system
 * takes one, and the window comes back from the taskbar or the Dock when the game asks. `DESKTOP_DEV=1` runs the source
 * in Electron. No match is started.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron } from 'playwright-core';
import { check, until } from './play.mjs';

const SITE = process.env.DESKTOP_SITE ?? 'https://play.rollisle.com';
const root = join(import.meta.dirname, '..');
const packaged = {
  darwin: join(root, 'desktop/out/Rollisle-darwin-arm64/Rollisle.app/Contents/MacOS/Rollisle'),
  win32: join(process.env.LOCALAPPDATA ?? '', 'Programs/rollisle/Rollisle.exe'),
}[process.platform];
const profile = `--user-data-dir=${mkdtempSync(join(tmpdir(), 'rollisle-'))}`;
const app = await _electron.launch(
  process.env.DESKTOP_DEV === '1'
    ? {
        args: ['--no-sandbox', join(root, 'desktop'), profile],
        executablePath: process.env.ELECTRON,
      }
    : { executablePath: packaged, args: [profile] },
);
const page = await app.firstWindow();
await page.waitForURL(`${SITE}/**`, { timeout: 60_000 });
await page.waitForLoadState();

check(
  await page.evaluate(() => Notification.permission === 'granted'),
  'the game may show notifications',
);
const shown = await page.evaluate(
  () =>
    new Promise((done) => {
      const n = new Notification('Rollisle', { body: 'Твій хід', tag: 'yourTurn' });
      n.onshow = () => done(true);
      setTimeout(() => done(false), 10_000);
    }),
);
// Not a check: a Mac waits for a person to allow it, and a runner has nobody.
console.log(`note: the system ${shown ? 'showed' : 'did not show'} the notification`);

const win = (what) =>
  app.evaluate(({ BrowserWindow }, what) => BrowserWindow.getAllWindows()[0][what](), what);
await app.evaluate(({ shell }) => {
  globalThis.opened = [];
  shell.openExternal = (url) => Promise.resolve(void globalThis.opened.push(url));
});
await win('minimize');
await until(() => win('isMinimized'), 'the window is minimized');
await page.evaluate(() => void window.open('https://example.com/', 'rollisle-front'));
await until(
  async () => (await app.evaluate(() => globalThis.opened)).length === 1,
  'another site under that name opens outside',
);
check(await win('isMinimized'), 'and does not raise the window');
await page.evaluate(() => void window.open(window.location.href, 'rollisle-front'));
await until(async () => !(await win('isMinimized')), 'the game brings its window back');
check((await app.evaluate(() => globalThis.opened)).length === 1, 'and opens nothing outside');
await app.close();
