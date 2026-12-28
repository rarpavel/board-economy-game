/** The installed Windows app (after windows-install.mjs) against the live site: a guest starts a match, a restart keeps the guest, uninstalling leaves nothing that opens the app. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { keptGuest, startFirstMatch, until } from './play.mjs';
import { addressCommand, exe, folder, root, shortcut, start } from './windows-app.mjs';

const shots = join(root, 'shots');
mkdirSync(shots, { recursive: true });

let { app, page } = await start();
await startFirstMatch(page);
await page.waitForTimeout(5000);
await page.screenshot({ path: join(shots, 'windows-match.png') });
await app.close();

({ app, page } = await start());
await keptGuest(page);
await page.screenshot({ path: join(shots, 'windows-restart.png') });
await app.close();

execFileSync(join(folder, 'Uninstall Rollisle.exe'), ['/S']);
await until(
  async () => !existsSync(exe) && !existsSync(shortcut) && addressCommand() === null,
  'it uninstalls',
);
