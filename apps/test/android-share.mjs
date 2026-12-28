/* global document, location */
/**
 * The debug APK's share menu on an emulator: a picture from the page (packages/client/src/match/shareResult.ts) reaches
 * the system's menu together with its text. No player on the server: the page is not used past its first screen.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { _android } from 'playwright-core';
import { check, until } from './play.mjs';

const PKG = 'com.ralevio.rollisle';
const SITE = 'https://play.rollisle.com';
const shots = join(import.meta.dirname, '../shots');
mkdirSync(shots, { recursive: true });

const adb = (...args) => execFileSync('adb', args, { maxBuffer: 64 * 1024 * 1024 });
const sh = (cmd) => adb('shell', cmd).toString();
const shot = (name) => writeFileSync(join(shots, name), adb('exec-out', 'screencap', '-p'));
const inFront = () =>
  /topResumedActivity=.*com\.ralevio\.rollisle/.test(sh('dumpsys activity activities'));
/** The system's menu itself: «not in front» is also true while the game only pauses. */
const menuUp = () =>
  /topResumedActivity=.*(Chooser|Resolver)/.test(sh('dumpsys activity activities'));
const kept = () =>
  sh(`run-as ${PKG} find cache/shared -name '*.png' 2> /dev/null || true`)
    .split('\n')
    .filter(Boolean);

const [device] = await _android.devices();
check(device !== undefined, 'an emulator is running');
device.setDefaultTimeout(60_000);

try {
  sh(`am start -W -n ${PKG}/.MainActivity`);
  const page = await (await device.webView({ pkg: PKG })).page();
  await page.waitForURL(`${SITE}/**`, { timeout: 60_000 });
  await page.waitForLoadState();

  const can = await page.evaluate(() => {
    const file = (type) => new File(['x'], 'x', { type });
    return [
      navigator.canShare({ text: 'x' }),
      navigator.canShare({ files: [file('image/png')], text: 'x' }),
      navigator.canShare({ files: [file('text/html')] }),
      navigator.canShare({ files: [file('image/png'), file('image/png')] }),
      navigator.canShare(),
    ];
  });
  check(can.join() === 'true,true,false,false,false', `the page knows what goes (${can.join()})`);

  /** A picture as big as the game's, and its fingerprint. */
  const share = () =>
    page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1080;
      const c = canvas.getContext('2d');
      for (let i = 0; i < 4000; i++) {
        c.fillStyle = `hsl(${(i * 37) % 360} 70% 60%)`;
        c.fillRect((i * 97) % 1080, (i * 61) % 1080, 60, 60);
      }
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
      await navigator.share({
        files: [new File([blob], 'rollisle.png', { type: 'image/png' })],
        text: 'Rollisle test https://play.rollisle.com',
      });
      const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
      return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
    });

  const hash = await share();
  await until(menuUp, 'the share menu opens over the game');
  await new Promise((r) => setTimeout(r, 4000));
  shot('p1-share-picture.png');
  check(kept().length === 1, 'one picture is kept');
  const saved = adb('exec-out', 'run-as', PKG, 'cat', kept()[0]);
  check(createHash('sha256').update(saved).digest('hex') === hash, 'the picture is whole');
  const grants = sh('dumpsys activity permissions');
  check(
    grants.includes(`${PKG}.shared/shared/`),
    'the menu may read the picture, by its one address',
  );
  sh('input keyevent KEYCODE_BACK');
  await until(inFront, 'Back returns to the game');

  await share();
  await until(menuUp, 'the menu opens again');
  check(kept().length === 2, 'the next picture does not replace the one an app may still read');
  sh('input keyevent KEYCODE_BACK');
  await until(inFront, 'the game is back');

  await page.evaluate(() => navigator.share({ text: 'Rollisle test', url: location.origin }));
  await until(menuUp, 'text alone still opens the menu');
  await new Promise((r) => setTimeout(r, 3000));
  shot('p2-share-text.png');
  sh('input keyevent KEYCODE_BACK');
  await until(inFront, 'the game is back');
  check(!sh('logcat -b crash -d').includes(PKG), 'the app has not crashed');
} catch (e) {
  shot('share-failed.png');
  writeFileSync(join(shots, 'share-logcat.txt'), adb('logcat', '-b', 'main,system,crash', '-d'));
  throw e;
} finally {
  sh(`am force-stop ${PKG}`);
  await device.close();
}
