/* global window, document */
/**
 * «Тема» in the Android shell (spec §25 З921) on an emulator against the live site: the page hears the phone's own theme
 * while the game is open, and no start shows a flash of the other theme, by pictures taken all the way from the launcher.
 * It starts no match and no guest.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { _android } from 'playwright-core';
import { forgetCopy } from './forget-copy.mjs';
import { check, until } from './play.mjs';

const PKG = 'com.ralevio.rollisle';
const MAIN = `${PKG}/.MainActivity`;
const shots = join(import.meta.dirname, '../shots');
mkdirSync(shots, { recursive: true });
const adb = (...args) => execFileSync('adb', args, { maxBuffer: 64 * 1024 * 1024 });
const sh = (cmd) => adb('shell', cmd).toString();
const phone = (dark) => sh(`cmd uimode night ${dark ? 'yes' : 'no'}`);
const settle = (ms) => new Promise((r) => setTimeout(r, ms));

/** The game's background at the left edge, half way down: 'dark', 'light' or null for anything else. */
function edge() {
  const raw = adb('exec-out', 'screencap');
  const [width, height] = [raw.readUInt32LE(0), raw.readUInt32LE(4)];
  const at = raw.length - width * height * 4 + (Math.floor(height / 2) * width + 12) * 4;
  const near = (hex) =>
    [0, 1, 2].every(
      (i) => Math.abs(raw[at + i] - Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)) < 6,
    );
  return near('1f1915') ? 'dark' : near('fbf6ee') ? 'light' : null;
}

const [device] = await _android.devices();
check(device !== undefined, 'an emulator is running');
device.setDefaultTimeout(60_000);
const open = async () => {
  const page = await (await device.webView({ pkg: PKG })).page();
  await page.waitForURL('https://play.rollisle.com/**');
  await page.getByRole('button', { name: 'Українська' }).waitFor();
  return page;
};
const hears = (page) =>
  page.evaluate(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
const look = (page) => page.evaluate(() => document.documentElement.dataset.theme ?? 'light');

/** A cold start; every picture until the game shows. */
async function start(name, want) {
  sh(`am force-stop ${PKG}`);
  await settle(1500);
  execFileSync('adb', ['logcat', '-c']);
  sh(`am start -n ${MAIN}`);
  const seen = [];
  for (const end = Date.now() + 9000; Date.now() < end;) seen.push(edge());
  writeFileSync(join(shots, `theme-${name}.png`), adb('exec-out', 'screencap', '-p'));
  console.log(`note: ${name}: ${seen.map((s) => s ?? '-').join(' ')}`);
  check(seen.includes(want), `${name}: the start is ${want}`);
  check(!seen.includes(want === 'dark' ? 'light' : 'dark'), `${name}: with no flash of the other`);
  return open();
}
/** As the game does it in Settings. */
const choose = async (page, choice) => {
  await page.evaluate((c) => {
    localStorage.setItem('rl.theme', c);
    window.rollisleTheme(c);
  }, choice);
  await settle(1500);
};

try {
  phone(true);
  let page = await start('first-on-dark-phone', 'light');
  check(await hears(page), 'the page hears that the phone is dark');
  check((await look(page)) === 'light', 'and stays light until the player chooses');

  await choose(page, 'dark');
  phone(false);
  page = await start('dark-on-light-phone', 'dark');
  check(!(await hears(page)), 'the page hears that the phone is light');
  check((await look(page)) === 'dark', 'and stays dark, as chosen');

  await choose(page, 'system');
  page = await start('system-on-light-phone', 'light');
  phone(true);
  await until(async () => (await look(page)) === 'dark', 'the open game goes dark with the phone');
  phone(false);
  await until(async () => (await look(page)) === 'light', 'and light again');
  phone(true);
  page = await start('system-on-dark-phone', 'dark');

  await forgetCopy(page);
  sh(`am force-stop ${PKG}`);
  sh('svc wifi disable; svc data disable');
  await settle(4000);
  sh(`am start -W -n ${MAIN}`);
  const offline = await (await device.webView({ pkg: PKG })).page();
  await offline.locator('#again').waitFor();
  check((await look(offline)) === 'dark', '«No connection» is dark too');
  await until(() => edge() === 'dark', 'also on the screen');
} finally {
  writeFileSync(join(shots, 'theme-last.png'), adb('exec-out', 'screencap', '-p'));
  sh('svc wifi enable; svc data enable');
  phone(false);
  await settle(10_000); // the network is back for the next steps
  await device.close();
}
