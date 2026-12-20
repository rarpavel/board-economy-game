/**
 * Issue 112 (spec 112-level-rewards, part 2a) against the server with Postgres: a guest put at level 7 by the dev
 * route (DEV_PROGRESS=1) wears «Мотузка» and «Новосілля»; another player sees the frame and the title next to them in
 * the waiting room, and in the match HUD the frame only (the title is never in the HUD, D182).
 */
import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { DB_SERVER_PORT } from '../playwright.db.config.ts';
import { openPlay } from '../e2e/hub.ts';

const API = `http://127.0.0.1:${DB_SERVER_PORT}`;

async function open(browser: Browser, token: string): Promise<Page> {
  const context = await browser.newContext();
  await context.addInitScript((t) => localStorage.setItem('rollisle.session', t), token);
  return context.newPage();
}

test('a frame and a title show to others in the room; the HUD shows the frame only', async ({
  browser,
  playwright,
}) => {
  // Each guest from its own request context: a session cookie kept from the last sign-in would be reused.
  const guest = async (dress?: (r: APIRequestContext, auth: string) => Promise<void>) => {
    const own = await playwright.request.newContext();
    try {
      const r = await own.post(`${API}/api/auth/sign-in/anonymous`);
      expect(r.ok()).toBe(true);
      const token = ((await r.json()) as { token: string }).token;
      if (dress !== undefined) await dress(own, `Bearer ${token}`);
      return token;
    } finally {
      await own.dispose();
    }
  };
  const hostToken = await guest(async (r, Authorization) => {
    const level = await r.post(`${API}/dev/level`, {
      headers: { Authorization },
      data: { level: 7 },
    });
    expect(level.ok()).toBe(true);
    for (const [slot, itemId] of [
      ['frame', 'frame.rope'],
      ['title', 'title.housewarming'],
    ] as const) {
      const put = await r.put(`${API}/api/profile/appearance`, {
        headers: { Authorization },
        data: { slot, itemId },
      });
      expect(put.status()).toBe(200);
    }
  });
  const otherToken = await guest();

  const host = await open(browser, hostToken);
  await host.goto('/');
  await openPlay(host);
  await host.getByRole('button', { name: 'Створити кімнату' }).click();
  const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
  expect(code).toMatch(/^[A-Z0-9]{6}$/);

  const other = await open(browser, otherToken);
  await other.goto(`/?room=${code}`);
  await expect(other.getByTestId('room-code')).toHaveText(code);
  await expect(other.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);

  // Waiting room: the host's row has the ring and the title; nobody else wears anything.
  for (const p of [host, other]) {
    await expect(p.getByTestId('frame-ring')).toHaveCount(1);
    await expect(p.getByTestId('frame-ring')).toHaveAttribute('data-frame', 'frame.rope');
    await expect(p.getByTestId('worn-title')).toHaveText(['Новосілля']);
  }

  await host.getByRole('button', { name: 'Старт' }).click();
  for (const p of [host, other]) {
    await expect(p.getByTestId('match')).toHaveAttribute('data-seat', /^\d+$/);
    await expect(p.getByTestId('player')).toHaveCount(4);
    await expect(p.getByTestId('frame-ring').first()).toHaveAttribute('data-frame', 'frame.rope');
    await expect(p.getByTestId('worn-title')).toHaveCount(0);
  }
});
