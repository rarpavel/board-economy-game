/**
 * The APK made of the Google Play file, on an emulator (.github/workflows/apps.yml): it opens the game and marks itself
 * as a store build, by which the game shows nothing for sale (З850). It starts no match.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { _android } from 'playwright-core';
import { check } from './play.mjs';

const PKG = 'com.ralevio.rollisle';
const shots = join(import.meta.dirname, '../shots');
const adb = (...args) => execFileSync('adb', args, { maxBuffer: 64 * 1024 * 1024 });

const [device] = await _android.devices();
check(device !== undefined, 'an emulator is running');
device.setDefaultTimeout(60_000);
try {
  adb('shell', `am start -W -n ${PKG}/.MainActivity`);
  // The build is closed to a debugger, but Android lets one in on this emulator's system image (userdebug).
  const page = await (await device.webView({ pkg: PKG })).page();
  await page.waitForURL('https://play.rollisle.com/**');
  const ua = await page.evaluate(() => navigator.userAgent);
  console.log(ua);
  check(/\bRollisleApp\/1\.1\b/.test(ua), 'the page can tell the app');
  check(/\bRollisleStore\/1\b/.test(ua), 'the page can tell the store build');
  await page.getByRole('button', { name: 'Українська' }).waitFor();
  console.log('ok: the game opens');
} finally {
  writeFileSync(join(shots, '10-store.png'), adb('exec-out', 'screencap', '-p'));
  await device.close();
}
