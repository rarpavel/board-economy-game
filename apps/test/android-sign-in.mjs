/* global window, location, document, history */
/**
 * The debug APK's part of the Google sign-in (docs/specs/109-app-google-sign-in.md) on an emulator: Google's address
 * leaves for the browser, and the way back reaches the page. No Google account and no player on the server: the page's
 * own half is tested in packages/client.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { _android } from 'playwright-core';
import { check, until } from './play.mjs';

const PKG = 'com.ralevio.rollisle';
const SITE = 'https://play.rollisle.com';
const CODE = 'Ab1'.repeat(10) + 'zz';
const shots = join(import.meta.dirname, '../shots');
mkdirSync(shots, { recursive: true });

const adb = (...args) => execFileSync('adb', args, { maxBuffer: 64 * 1024 * 1024 });
const sh = (cmd) => adb('shell', cmd).toString();
const shot = (name) => writeFileSync(join(shots, name), adb('exec-out', 'screencap', '-p'));
const inFront = () =>
  /topResumedActivity=.*com\.ralevio\.rollisle/.test(sh('dumpsys activity activities'));
/** What app-return.js makes the browser do: the address with the package by name. */
const comeBack = (query) =>
  sh(
    `am start -W -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d '${PKG}://signin?${query}' ${PKG}`,
  );

const [device] = await _android.devices();
check(device !== undefined, 'an emulator is running');
device.setDefaultTimeout(60_000);
const open = async () => (await device.webView({ pkg: PKG })).page();

try {
  sh(`am start -W -n ${PKG}/.MainActivity`);
  let page = await open();
  await page.waitForURL(`${SITE}/**`, { timeout: 60_000 });
  await page.waitForLoadState();
  // The page's half, as net/appSocial.ts puts it there.
  await page.evaluate(() => {
    window.taken = [];
    window.rollisleSignInReturn = (fragment) => window.taken.push(fragment) > 0;
  });
  const taken = () => page.evaluate(() => window.taken ?? null);

  await page.evaluate(() => void window.open('https://accounts.google.com/', '_blank', 'noopener'));
  await until(() => !inFront(), 'Google opens outside the app');
  shot('s1-google.png');
  check((await taken())?.length === 0, 'the page of the game stays');

  comeBack(`code=${CODE}`);
  await until(inFront, 'the way back opens the app');
  await until(async () => (await taken())?.length === 1, 'the page gets the code');
  check((await taken())[0] === `app=${CODE}`, 'the code is whole');
  comeBack('error=cancelled');
  await until(async () => (await taken())?.length === 2, 'the page gets the error');
  check((await taken())[1] === 'app-error=cancelled', 'the error is named');
  comeBack('code=x%27)%3Balert(1)//'); // The device's shell takes no bare quote; the app decodes it.
  comeBack('error=other');
  await new Promise((r) => setTimeout(r, 2000));
  check((await taken())?.length === 2, 'anything else goes no further');

  sh(`am force-stop ${PKG}`);
  await new Promise((r) => setTimeout(r, 2000));
  comeBack(`code=${CODE}`);
  page = await open();
  // The page of the game takes the code itself, or (a site older than the shell) is opened again with it.
  await until(
    () =>
      page
        .evaluate(
          (site) =>
            location.href === `${site}/` &&
            document.readyState === 'complete' &&
            (typeof window.rollisleSignInReturn === 'function' || history.length > 1),
          SITE,
        )
        .catch(() => false),
    'a closed app opens the game with the code',
    60_000,
  );
  shot('s2-cold.png');

  sh(`am force-stop ${PKG}`);
  await new Promise((r) => setTimeout(r, 2000));
  sh(`am start -W -a android.intent.action.VIEW -d '${SITE}/r/ZZZZZZ' ${PKG}`);
  page = await open();
  await page.waitForURL(`${SITE}/r/ZZZZZZ`, { timeout: 60_000 });
  console.log('ok: an invite link opens a closed app');
  check(!sh('logcat -b crash -d').includes(PKG), 'the app has not crashed');
  sh(`pm clear ${PKG}`); // The next test starts as a new player, not on this link.
} catch (e) {
  shot('s-failed.png');
  throw e;
} finally {
  await device.close();
}
