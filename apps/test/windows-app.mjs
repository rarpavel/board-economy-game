/** What the Windows tests share: where the installer puts the app, and the installed app under Playwright. */
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { _electron } from 'playwright-core';

export const root = join(import.meta.dirname, '..');
export const folder = join(process.env.LOCALAPPDATA ?? '', 'Programs/rollisle');
export const exe = join(folder, 'Rollisle.exe');
export const shortcut = join(
  process.env.APPDATA ?? '',
  'Microsoft/Windows/Start Menu/Programs/Rollisle.lnk',
);

/** The player's own profile, not a temporary one: Windows starts the app without our arguments (sign-in). */
export async function start(...args) {
  const app = await _electron.launch({ executablePath: exe, args });
  const page = await app.firstWindow();
  await page.waitForURL('https://play.rollisle.com/**', { timeout: 60_000 });
  return { app, page };
}

/** The command Windows runs for the app's address, or null. */
export function addressCommand() {
  try {
    return execFileSync(
      'reg',
      ['query', 'HKCU\\Software\\Classes\\com.ralevio.rollisle\\shell\\open\\command', '/ve'],
      { stdio: ['ignore', 'pipe', 'ignore'] },
    ).toString();
  } catch {
    return null;
  }
}
