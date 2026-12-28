/** The packaged Mac app against the live site (.github/workflows/apps.yml): it starts, a guest starts a match, a restart keeps the guest. */
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron } from 'playwright-core';
import { check, startFirstMatch } from './play.mjs';

const root = join(import.meta.dirname, '..');
const shots = join(root, 'shots');
mkdirSync(shots, { recursive: true });
const executablePath = join(
  root,
  'desktop/out/Rollisle-darwin-arm64/Rollisle.app/Contents/MacOS/Rollisle',
);
const profile = mkdtempSync(join(tmpdir(), 'rollisle-'));
const start = async () => {
  const app = await _electron.launch({ executablePath, args: [`--user-data-dir=${profile}`] });
  const page = await app.firstWindow();
  await page.waitForURL('https://play.rollisle.com/**', { timeout: 60_000 });
  return { app, page };
};

let { app, page } = await start();
check(
  /\bRollisleApp\/1\b/.test(await page.evaluate(() => navigator.userAgent)),
  'the page can tell the app',
);
check(await page.evaluate(() => typeof require === 'undefined'), 'the page has no Node');
await startFirstMatch(page);
await page.waitForTimeout(5000);
await page.screenshot({ path: join(shots, 'mac-match.png') });
await app.close();

({ app, page } = await start());
await page.waitForTimeout(8000);
await page.screenshot({ path: join(shots, 'mac-restart.png') });
check((await page.getByTestId('onboarding').count()) === 0, 'the guest is kept after a restart');
await app.close();
