/**
 * The debug APK on an emulator against the live site (.github/workflows/apps.yml): a guest starts a match, leaves the
 * app and comes back, restarts it, opens an invite link and loses the network. It leaves one guest on the server.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { _android } from 'playwright-core';
import { forgetCopy } from './forget-copy.mjs';
import { check, keptGuest, startFirstMatch, until } from './play.mjs';

const PKG = 'com.ralevio.rollisle';
const MAIN = `${PKG}/.MainActivity`;
const SITE = 'https://play.rollisle.com';
const shots = join(import.meta.dirname, '../shots');
mkdirSync(shots, { recursive: true });

const adb = (...args) => execFileSync('adb', args, { maxBuffer: 64 * 1024 * 1024 });
const sh = (cmd) => adb('shell', cmd).toString();
const shot = (name) => writeFileSync(join(shots, name), adb('exec-out', 'screencap', '-p'));
const inFront = () =>
  /topResumedActivity=.*com\.ralevio\.rollisle/.test(sh('dumpsys activity activities'));
const noCrash = () => check(!sh('logcat -b crash -d').includes(PKG), 'the app has not crashed');
const settle = (ms) => new Promise((r) => setTimeout(r, ms));

const [device] = await _android.devices();
check(device !== undefined, 'an emulator is running');
device.setDefaultTimeout(60_000);
const open = async () => (await device.webView({ pkg: PKG })).page();

try {
  sh(`am start -W -n ${MAIN}`);
  let page = await open();
  await page.waitForURL(`${SITE}/**`, { timeout: 60_000 });
  const ua = await page.evaluate(() => navigator.userAgent);
  console.log(ua);
  check(/\bRollisleApp\/1\b/.test(ua), 'the page can tell the app');
  check(
    await page.evaluate(() => 'share' in navigator && 'wakeLock' in navigator),
    'share and wake lock are there',
  );
  await settle(3000);
  shot('1-start.png');

  await startFirstMatch(page);
  await settle(5000);
  shot('2-match.png');
  const seat = () =>
    page.evaluate(() => JSON.parse(sessionStorage.getItem('rollisle.seat') ?? '{}').matchId);
  const mine = await seat();
  check(mine !== undefined, 'the match has a seat');

  const pid = () => sh(`pidof ${PKG} || true`).trim();
  const before = pid();
  sh('input keyevent KEYCODE_HOME');
  await until(() => !inFront(), 'Home leaves the app');
  await settle(20_000);
  sh(`am start -W -n ${MAIN}`);
  await until(inFront, 'the app is back');
  await settle(5000);
  if (pid() !== before) {
    // A busy emulator may close any app in the background, and a phone may too: the game then offers the match again.
    console.log('note: Android closed the app in the background');
    console.log(
      sh(`logcat -b events -d | grep -E 'am_(kill|proc_died|crash)' | grep ${PKG} || true`),
    );
    noCrash();
    page = await open();
    await page.getByTestId('return-match').getByRole('button').first().click();
    await page.getByTestId('match').waitFor({ state: 'attached' });
  }
  check((await seat()) === mine, 'the same match after 20 s in the background');
  await page.getByTestId('board-slot').locator('canvas').waitFor();
  console.log('ok: the board is on');
  shot('3-back-from-background.png');

  sh('input keyevent KEYCODE_BACK');
  await settle(2000);
  shot('4-back-key.png');
  check(inFront(), 'Back in a match does not close the app');
  check((await seat()) === mine, 'Back in a match does not leave it');

  sh(`am force-stop ${PKG}`);
  await settle(2000);
  sh(`am start -W -n ${MAIN}`);
  page = await open();
  await page.waitForLoadState();
  await settle(8000);
  shot('5-restart.png');
  await keptGuest(page);

  sh(`am start -W -a android.intent.action.VIEW -d '${SITE}/r/ZZZZZZ' ${PKG}`);
  // The guest still has a match, so the game offers that first and keeps the link in the address.
  await page.waitForURL(`${SITE}/r/ZZZZZZ`);
  await page.getByTestId('return-match').waitFor();
  console.log('ok: an invite link opens in the app');
  await settle(4000);
  shot('6-link.png');

  await forgetCopy(page);
  sh(`am force-stop ${PKG}`);
  sh('svc wifi disable; svc data disable');
  await settle(4000);
  sh(`am start -W -n ${MAIN}`);
  await settle(8000);
  shot('7-offline.png');
  page = await open();
  await page.locator('#again').waitFor();
  console.log('ok: without a network the app says so');
  sh('svc wifi enable; svc data enable');
  await settle(10_000);
  await page.locator('#again').click();
  await page.waitForURL(`${SITE}/**`);
  console.log('ok: «Спробувати ще» opens the game');
  // The game installs its service worker again now. Playwright talks to a new worker at once, and an app removed in that
  // moment breaks the pipe and ends the test.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await settle(8000);

  // The file people get is the release build, shrunk by R8 and closed to a debugger: see that it starts and stays up.
  adb('uninstall', PKG);
  adb('install', process.env.RELEASE_APK);
  sh(`am start -W -n ${MAIN}`);
  await settle(20_000);
  shot('8-release.png');
  check(inFront(), 'the release build starts');
  noCrash();
} catch (e) {
  shot('failed.png');
  writeFileSync(join(shots, 'logcat.txt'), adb('logcat', '-b', 'main,system,crash,events', '-d'));
  throw e;
} finally {
  await device.close();
}
