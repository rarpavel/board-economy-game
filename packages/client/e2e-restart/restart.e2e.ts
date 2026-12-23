/**
 * #64 acceptance: the game server dies mid match (kill -9) and starts again; both tabs show the restore banner,
 * rejoin by matchId with their stored seat and can act. The test owns the server process.
 * Network audit r2 N3: with no proxy in front and no word from the server, a tab cannot tell a dead server from its
 * own lost line, so the banner says «Відновлюємо зв'язок…» (on the VPS, Caddy's 502 makes it «Сервер оновлюється»).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { RESTART_SERVER_PORT } from '../playwright.restart.config.ts';
import { openPlay } from '../e2e/hub.ts';

const MAIN = fileURLToPath(new URL('../../server/src/main.ts', import.meta.url));
// A machine id of its own: leftovers of other runs are not this machine's to restore at once.
const MACHINE = `e2e-restart-${randomUUID().slice(0, 8)}`;
let server: ChildProcess | null = null;

async function startServer(): Promise<void> {
  const child = spawn(process.execPath, [MAIN], {
    env: { ...process.env, PORT: String(RESTART_SERVER_PORT), FLY_MACHINE_ID: MACHINE },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server = child;
  let log = '';
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`server did not start:\n${log}`)), 30_000);
    child.stdout?.on('data', (d: Buffer) => {
      log += d.toString();
      if (log.includes('rollisle server listening on')) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.stderr?.on('data', (d: Buffer) => (log += d.toString()));
    child.once('exit', (code) => reject(new Error(`server exited ${code}:\n${log}`)));
  });
}

async function killServer(): Promise<void> {
  const child = server;
  server = null;
  if (child === null || child.exitCode !== null) return;
  const gone = new Promise((r) => child.once('exit', r));
  child.kill('SIGKILL');
  await gone;
}

test.beforeAll(() => {
  if (process.env['DATABASE_URL'] === undefined) throw new Error('DATABASE_URL is required');
});
test.afterAll(killServer);

async function newPlayer(browser: Browser): Promise<Page> {
  return (await browser.newContext()).newPage();
}

const seqOf = async (p: Page): Promise<number> =>
  Number(await p.getByTestId('match').getAttribute('data-seq'));

test('kill -9 mid match: both tabs show the banner, rejoin and play on', async ({ browser }) => {
  await startServer();
  const host = await newPlayer(browser);
  await host.goto('/');
  // Two seats, both people: no bot moves while the server is down.
  await openPlay(host);
  await host.getByRole('button', { name: 'Місця −' }).click();
  await host.getByRole('button', { name: 'Місця −' }).click();
  await expect(host.getByTestId('seats')).toHaveText('2');
  await host.getByRole('button', { name: 'Створити кімнату' }).click();
  const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
  const guest = await newPlayer(browser);
  await guest.goto(`/?room=${code}`);
  await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
  await host.getByRole('button', { name: 'Старт' }).click();
  for (const p of [host, guest]) {
    await expect(p.locator('.role-card')).toHaveCount(2);
    await p.locator('.role-card').first().click();
  }
  const roll = (p: Page) => p.getByRole('button', { name: 'Кинути', exact: true });
  const anyRoll = async (): Promise<boolean> =>
    (await roll(host).isVisible()) || (await roll(guest).isVisible());
  await expect.poll(anyRoll, { timeout: 30_000 }).toBe(true);
  const before = await seqOf(host);
  const seats = [
    await host.getByTestId('match').getAttribute('data-seat'),
    await guest.getByTestId('match').getAttribute('data-seat'),
  ];
  // Let the write-behind land (D123: an action inside its window may be lost; that case is the server test #65).
  await host.waitForTimeout(1_000);

  await killServer();
  for (const p of [host, guest]) {
    await expect(p.getByText("Відновлюємо зв'язок…")).toBeVisible({
      timeout: 20_000,
    });
  }
  await startServer();
  for (const [i, p] of [host, guest].entries()) {
    await expect(p.getByText("Відновлюємо зв'язок…")).toHaveCount(0, {
      timeout: 30_000,
    });
    await expect(p.getByTestId('match')).toHaveAttribute('data-seat', seats[i] ?? '');
    expect(await seqOf(p)).toBe(before);
  }

  // Whoever has the turn rolls; the journal moves on.
  await expect.poll(anyRoll, { timeout: 30_000 }).toBe(true);
  const mover = (await roll(host).isVisible()) ? host : guest;
  await roll(mover).click();
  await expect.poll(() => seqOf(mover)).toBeGreaterThan(before);
});
