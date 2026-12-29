/* global document */
/**
 * «Тема» in the desktop shell (spec §25 З921): the window has the colour of the chosen theme before the page has drawn.
 * `DESKTOP_DEV=1` runs the source in Electron. No match is started.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron } from 'playwright-core';
import { forgetCopy } from './forget-copy.mjs';
import { check, until } from './play.mjs';

const SITE = process.env.DESKTOP_SITE ?? 'https://play.rollisle.com';
const root = join(import.meta.dirname, '..');
const packaged = {
  darwin: join(root, 'desktop/out/Rollisle-darwin-arm64/Rollisle.app/Contents/MacOS/Rollisle'),
  win32: join(process.env.LOCALAPPDATA ?? '', 'Programs/rollisle/Rollisle.exe'),
}[process.platform];
const profile = `--user-data-dir=${mkdtempSync(join(tmpdir(), 'rollisle-'))}`;
async function start() {
  // `colorScheme: null`: the page hears the system, not Playwright's own light.
  const app = await _electron.launch(
    process.env.DESKTOP_DEV === '1'
      ? {
          args: ['--no-sandbox', join(root, 'desktop'), profile],
          executablePath: process.env.ELECTRON,
          colorScheme: null,
        }
      : { executablePath: packaged, args: [profile], colorScheme: null },
  );
  const page = await app.firstWindow();
  const color = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].getBackgroundColor().toLowerCase(),
    );
  // Before the page can have told anything: what the window was made with.
  const first = await color();
  await page.waitForURL(`${SITE}/**`, { timeout: 60_000 });
  await page.waitForLoadState();
  return { app, page, color, first };
}
/** The game puts the choice on at a start; `theme-color` changes with it. */
const choose = async (page, choice) => {
  await page.evaluate((c) => localStorage.setItem('rl.theme', c), choice);
  await page.reload();
};
const system = (app, theme) =>
  app.evaluate(({ nativeTheme }, theme) => void (nativeTheme.themeSource = theme), theme);

let { app, page, color, first } = await start();
check(first === '#fbf6ee', 'the first start is light');
await choose(page, 'dark');
await until(async () => (await color()) === '#1f1915', 'the window goes dark with the game');
await app.context().setOffline(true);
await forgetCopy(page);
await page.reload().catch(() => undefined);
await page.locator('#again').waitFor();
await page.waitForTimeout(1000);
check((await color()) === '#1f1915', '«No connection» leaves the window dark');
check(
  await page.evaluate(() => document.documentElement.dataset.theme === 'dark'),
  'and is dark itself',
);
await app.close();

({ app, page, color, first } = await start());
check(first === '#1f1915', 'the next start is dark at once');
await system(app, 'light');
await choose(page, 'system');
await until(async () => (await color()) === '#fbf6ee', '«as in the system» is light with it');
await system(app, 'dark');
await until(async () => (await color()) === '#1f1915', 'and dark with it');
await until(
  () => page.evaluate(() => document.documentElement.dataset.theme === 'dark'),
  'the page as well',
);
await app.close();
