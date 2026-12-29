/** Probe for the store texts (not for main): what the Google Play build does without a network, against the live site. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { _android } from 'playwright-core';
import { check, until } from './play.mjs';

const PKG = 'com.ralevio.rollisle';
const shots = join(import.meta.dirname, '../shots');
mkdirSync(shots, { recursive: true });
const adb = (...args) => execFileSync('adb', args, { maxBuffer: 64 * 1024 * 1024 });
const sh = (cmd) => adb('shell', cmd).toString();
const shot = (n) => writeFileSync(join(shots, n), adb('exec-out', 'screencap', '-p'));
const settle = (ms) => new Promise((r) => setTimeout(r, ms));
console.log(`permission: ${process.env.PERM}`);
const [device] = await _android.devices();
device.setDefaultTimeout(60_000);
const start = async () => {
  sh(`am start -W -n ${PKG}/.MainActivity`);
  return (await device.webView({ pkg: PKG })).page();
};
const restart = async () => {
  sh(`am force-stop ${PKG}`);
  await settle(3000);
  const page = await start();
  await settle(8000);
  console.log(`   at ${page.url()}, onLine ${await page.evaluate(() => navigator.onLine)}`);
  return page;
};
const openPlay = async (page) => {
  await page.getByTestId('hub-play').or(page.locator('.hub-side')).first().waitFor();
  if (await page.getByTestId('play-sheet').isVisible()) return;
  await page.getByTestId('hub-play').click();
  await page.getByTestId('play-sheet').waitFor();
  await settle(1500);
};
const network = (on) => sh(`svc wifi ${on ? 'enable' : 'disable'}; svc data ${on ? 'enable' : 'disable'}`);
const saved = (page) => page.evaluate(() => localStorage.getItem('rl.deviceMatch') !== null);

let page;
try {
  page = await start();
  await page.waitForURL('https://play.rollisle.com/**');
  const ua = await page.evaluate(() => navigator.userAgent);
  check(/\bRollisleStore\/1\b/.test(ua), 'this is the store build');
  await page.getByRole('button', { name: 'Українська' }).click();
  await page.getByTestId('birth-month').selectOption('3');
  await page.getByTestId('birth-year').selectOption('2000');
  await page.getByRole('button', { name: 'Далі' }).click();
  await page.getByTestId('nick').waitFor();
  await page.getByRole('button', { name: 'Далі' }).click();
  await page.getByTestId('hub-play').or(page.getByTestId('onb-fork')).first().waitFor();
  await settle(3000);
  shot('off-0-online.png');
  const fork = page.getByTestId('onb-fork');
  if ((await fork.count()) > 0 && (await fork.isVisible()))
    await fork.getByRole('button', { name: 'Закрити' }).click();
  const t0 = Date.now();
  await until(
    () =>
      page.evaluate(async () => {
        for (const n of await caches.keys())
          if (n.startsWith('rl-offline-') && (await (await caches.open(n)).match('/'))) return true;
        return false;
      }),
    'the copy of the game is kept',
    180_000,
  );
  console.log(`   copy after ${Math.round((Date.now() - t0) / 1000)} s`);

  network(false);
  await settle(4000);
  page = await restart();
  check(!(await page.locator('#again').isVisible()), 'no «No connection» page without a network');
  await openPlay(page);
  shot('off-1-hub.png');
  const own = page.getByTestId('device-start');
  await settle(5000);
  if (await own.isVisible()) console.log('ok: BOTS: offered at once');
  else {
    console.log('note: BOTS: not offered, only the ordinary button');
    const t1 = Date.now();
    await page.getByTestId('play-bots').getByRole('button', { name: /^(Почати з ботами)$/ }).click();
    await until(async () => (await own.isVisible()) || (await page.getByTestId('hub-play').isVisible()), 'BOTS: the ordinary button gave up', 90_000);
    console.log(`   after ${Math.round((Date.now() - t1) / 1000)} s; offered: ${await own.isVisible()}`);
    shot('off-1b-after-try.png');
    await settle(2000);
    await openPlay(page);
  }
  await own.click();
  await page.locator('.screen.match').waitFor();
  await until(() => saved(page), 'BOTS: a match with bots runs without a network');
  await page.getByTestId('role-pick').getByRole('button').first().click();
  const roll = page.getByRole('button', { name: 'Кинути', exact: true });
  await roll.waitFor({ timeout: 90_000 });
  await roll.click();
  await settle(6000);
  check((await page.locator('.screen.match').count()) === 1, 'BOTS: the dice are rolled');
  shot('off-2-bots.png');

  page = await restart();
  await page.getByTestId('device-saved').getByRole('button').first().click();
  await page.locator('.screen.match').waitFor();
  console.log('ok: BOTS: goes on after the app was closed');

  await page.evaluate(() => localStorage.removeItem('rl.deviceMatch'));
  page = await restart();
  await openPlay(page);
  await page.getByTestId('challenges-open').click();
  await page.getByTestId('daily-start').click();
  await page.getByTestId('challenge-goal').waitFor();
  console.log(`ok: DAILY: ${await page.getByTestId('challenge-goal').innerText()}`);
  shot('off-3-daily.png');

  page = await restart();
  await page.evaluate(() => localStorage.removeItem('rl.deviceMatch'));
  page = await restart();
  await openPlay(page);
  await page.getByTestId('challenges-open').click();
  await page.getByTestId('challenge-group').getByRole('button').click();
  await page.locator('.screen.match').waitFor();
  console.log('ok: CHALLENGE: one of the six starts');

  page = await restart();
  await page.evaluate(() => localStorage.removeItem('rl.deviceMatch'));
  page = await restart();
  await openPlay(page);
  await page.getByTestId('together-open').click();
  await page.getByTestId('together-name').nth(0).fill('Оля');
  await page.getByTestId('together-name').nth(1).fill('Ігор');
  await page.getByTestId('together-start').click();
  for (let i = 0; i < 2; i++) {
    await page.getByTestId('pass-card').waitFor();
    await settle(1000);
    await page.getByTestId('pass-take').click();
    await page.locator('.role-card').first().click();
  }
  await page.getByTestId('pass-card').or(roll).first().waitFor();
  console.log('ok: TOGETHER: two people on one phone, both picked a role');
  shot('off-4-together.png');
} catch (e) {
  console.log(`FAIL at ${page?.url()}: ${String(e).slice(0, 500)}`);
  console.log((await page?.locator('body').innerText().catch(() => ''))?.slice(0, 400).replaceAll('\n', ' | '));
  shot('off-failed.png');
  throw e;
} finally {
  network(true);
  await device.close();
}
