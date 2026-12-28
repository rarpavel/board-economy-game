/* global window */
/**
 * The Windows installer and the shell's part of the Google sign-in (docs/specs/109-app-google-sign-in.md): it installs
 * without questions, Google's address leaves for the browser, and Windows brings the way back to the running app. No
 * match is started.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, until } from './play.mjs';
import { addressCommand, exe, root, shortcut, start } from './windows-app.mjs';

const CODE = 'Ab1'.repeat(10) + 'zz';

execFileSync(join(root, 'desktop/out/windows/Rollisle-windows.exe'), ['/S']);
check(existsSync(exe), 'the app is installed for this user');
check(existsSync(shortcut), 'the Start menu has it');
check(addressCommand()?.includes('Rollisle.exe" "--" "%1"') === true, 'it answers for its address');

let { app, page } = await start();
await page.waitForLoadState();
check(
  /\bRollisleApp\/1\.1\b/.test(await page.evaluate(() => navigator.userAgent)),
  'the page can tell the app',
);
check(await page.evaluate(() => typeof require === 'undefined'), 'the page has no Node');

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

/** As a browser does it: Windows finds the program for the address. */
const comeBack = (address) =>
  execFileSync('rundll32', ['url.dll,FileProtocolHandler', `com.ralevio.rollisle://${address}`]);
comeBack(`signin?code=${CODE}`);
await until(async () => (await taken())?.[0] === `app=${CODE}`, 'the page gets the code');
comeBack('signin?error=other');
comeBack(`other?code=${CODE}`);
comeBack('signin?error=cancelled');
await until(async () => (await taken())?.[1] === 'app-error=cancelled', 'and the error, no other');
await page.waitForTimeout(2000);
check((await taken())?.length === 2, 'anything else goes no further');
check(
  (await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)) === 1,
  'one window',
);
await app.close();

// The app was closed meanwhile: it starts with the code. The page is gone at once (it takes the code and opens the game),
// so the test looks for it in the network log.
const log = join(mkdtempSync(join(tmpdir(), 'rollisle-')), 'net.json');
({ app } = await start(`--log-net-log=${log}`, '--', `com.ralevio.rollisle://signin?code=${CODE}`));
await app.close();
check(
  readFileSync(log, 'utf8').includes('https://play.rollisle.com/auth-return.html'),
  'a closed app starts with the code',
);
