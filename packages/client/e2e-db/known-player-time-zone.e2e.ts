/**
 * Spec §25 З1062 against the server with Postgres: a player made without a time zone (Kyiv's by default) opens the game
 * in Toronto, and the server takes Toronto from the next Monday (D184). Opening it again changes nothing.
 */
import { expect, test } from '@playwright/test';
import { DB_SERVER_PORT } from '../playwright.db.config.ts';

const API = `http://127.0.0.1:${DB_SERVER_PORT}`;

test.use({ timezoneId: 'America/Toronto' });

test('a player who already exists gets the zone of the device', async ({ page, playwright }) => {
  const own = await playwright.request.newContext();
  const made = await own.post(`${API}/api/auth/sign-in/anonymous`);
  expect(made.ok()).toBe(true);
  const { token } = (await made.json()) as { token: string };
  const zones = async (): Promise<unknown[]> => {
    const r = await own.get(`${API}/api/auth/get-session`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const { user } = (await r.json()) as { user: Record<string, unknown> };
    return [user['timeZone'], user['timeZoneNext'] ?? null];
  };
  expect(await zones()).toEqual(['Europe/Kyiv', null]);

  await page.addInitScript((t) => localStorage.setItem('rollisle.session', t), token);
  await page.goto('/');
  await expect.poll(zones).toEqual(['Europe/Kyiv', 'America/Toronto']);

  const again = page.waitForResponse(
    (r) => r.url().endsWith('/api/profile/time-zone') && r.request().method() === 'PUT',
  );
  await page.reload();
  // Within the 30 days of D184, so refused; the zone that waits stays.
  expect((await again).status()).toBe(429);
  expect(await zones()).toEqual(['Europe/Kyiv', 'America/Toronto']);
  await own.dispose();
});
