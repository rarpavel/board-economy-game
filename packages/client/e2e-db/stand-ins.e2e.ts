/**
 * @shop The stand-in server of playwright.db.config.ts is what the purchase and email-login e2e need: storage, the
 * shop on, email login offered (DEV_EMAIL_CODES keeps the codes), and the client loads its hub against it.
 */
import { expect, test } from '@playwright/test';
import { DB_SERVER_PORT } from '../playwright.db.config.ts';
import { openPlay } from '../e2e/hub.ts';

const API = `http://127.0.0.1:${DB_SERVER_PORT}`;

test('@shop the server has the shop on and offers email login; the hub loads', async ({
  page,
  request,
}) => {
  const config = (await (await request.get(`${API}/api/config`)).json()) as {
    shopEnabled: boolean;
    logins?: string[];
  };
  expect(config.shopEnabled).toBe(true);
  expect(config.logins).toContain('email');

  await page.goto('/');
  await openPlay(page);
  await expect(page.getByRole('button', { name: 'Створити кімнату' })).toBeVisible({
    timeout: 20_000,
  });
});
