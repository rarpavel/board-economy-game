/* global window */
/**
 * The desktop shell's part of the Google sign-in (docs/specs/109-app-google-sign-in.md): Google's address leaves for the
 * browser, and the way back reaches the page. On macOS the packaged app gets the address from the system; elsewhere
 * (`DESKTOP_DEV=1`) the source runs in Electron and the test sends the system's event.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron } from 'playwright-core';
import { check, until } from './play.mjs';

const SITE = process.env.DESKTOP_SITE ?? 'https://play.rollisle.com';
const CODE = 'Ab1'.repeat(10) + 'zz';
const dev = process.env.DESKTOP_DEV === '1';
const root = join(import.meta.dirname, '..');
const bundle = join(root, 'desktop/out/Rollisle-darwin-arm64/Rollisle.app');
const profile = `--user-data-dir=${mkdtempSync(join(tmpdir(), 'rollisle-'))}`;
const app = await _electron.launch(
  dev
    ? {
        args: ['--no-sandbox', join(root, 'desktop'), profile],
        executablePath: process.env.ELECTRON,
      }
    : { executablePath: join(bundle, 'Contents/MacOS/Rollisle'), args: [profile] },
);
const page = await app.firstWindow();
await page.waitForURL(`${SITE}/**`, { timeout: 60_000 });
await page.waitForLoadState();

const emit = (url) =>
  app.evaluate(({ app }, url) => void app.emit('open-url', { preventDefault() {} }, url), url);
const comeBack = (query) => emit(`com.ralevio.rollisle://signin?${query}`);

await page.evaluate(() => {
  window.taken = [];
  window.rollisleSignInReturn = (fragment) => window.taken.push(fragment) > 0;
});
const taken = () => page.evaluate(() => window.taken ?? null);

await app.evaluate(({ shell }) => {
  globalThis.opened = [];
  shell.openExternal = (url) => Promise.resolve(void globalThis.opened.push(url));
});
await page.evaluate(() => void window.open('https://accounts.google.com/x', '_blank', 'noopener'));
await until(
  async () => (await app.evaluate(() => globalThis.opened))[0] === 'https://accounts.google.com/x',
  'Google opens outside the app',
);

if (dev) await comeBack(`code=${CODE}`);
else {
  const types = execFileSync('plutil', [
    '-extract',
    'CFBundleURLTypes',
    'json',
    '-o',
    '-',
    join(bundle, 'Contents/Info.plist'),
  ]).toString();
  check(types.includes('com.ralevio.rollisle'), 'the app answers for its address');
  execFileSync('open', ['-a', bundle, `com.ralevio.rollisle://signin?code=${CODE}`]);
}
await until(async () => (await taken())?.[0] === `app=${CODE}`, 'the page gets the code');
await comeBack('error=cancelled');
await until(async () => (await taken())?.[1] === 'app-error=cancelled', 'the page gets the error');
await comeBack("code=x');alert(1)//");
await comeBack('error=other');
await emit(`com.ralevio.rollisle://other?code=${CODE}`);
await page.waitForTimeout(1000);
check((await taken())?.length === 2, 'anything else goes no further');

// A page that is not the game yet: the app opens it with the code.
await page.evaluate(() => {
  delete window.rollisleSignInReturn;
});
await comeBack(`code=${CODE}`);
await until(
  async () => (await taken().catch(() => [])) === null,
  'otherwise the game starts with the code',
);
await page.waitForURL(`${SITE}/`);
await app.close();
