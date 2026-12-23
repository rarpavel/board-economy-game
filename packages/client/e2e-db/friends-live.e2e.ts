/**
 * Scenario audit r1 group 4 H3, two browsers on the server with Postgres: one guest sends a request by code while the
 * other waits on the hub. The other sees a badge on «Друзі» without reloading, opens it and accepts; the first one's
 * open «Друзі» shows the new friend without being reopened.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { DB_SERVER_PORT } from '../playwright.db.config.ts';

const API = `http://127.0.0.1:${DB_SERVER_PORT}`;

async function open(
  browser: Browser,
  token: string,
  viewport: { width: number; height: number },
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport });
  await context.addInitScript((t) => localStorage.setItem('rollisle.session', t), token);
  const page = await context.newPage();
  await page.goto('/');
  return { context, page };
}

const tagOf = (tag: number): string => `#${String(tag).padStart(4, '0')}`;

test('a request and its acceptance show up on the other screen by themselves', async ({
  browser,
  playwright,
}) => {
  test.setTimeout(90_000);
  const guest = async (): Promise<{ token: string; code: string; tag: number }> => {
    const own = await playwright.request.newContext();
    try {
      const r = await own.post(`${API}/api/auth/sign-in/anonymous`);
      expect(r.ok()).toBe(true);
      const token = ((await r.json()) as { token: string }).token;
      const view = await own.get(`${API}/api/friends`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const { code, tag } = (await view.json()) as { code: string; tag: number };
      return { token, code, tag };
    } finally {
      await own.dispose();
    }
  };
  const [a, b] = [await guest(), await guest()];
  const sender = await open(browser, a.token, { width: 390, height: 844 });
  const receiver = await open(browser, b.token, { width: 1440, height: 900 });
  try {
    await sender.page.getByTestId('open-friends').click();
    await sender.page.getByTestId('friend-code').fill(b.code);
    await sender.page.getByRole('button', { name: 'Додати', exact: true }).click();
    await expect(sender.page.getByTestId('friend-line')).toHaveText('Запит надіслано');

    // The receiver stays on the hub: «Друзі» gets a badge on the next inbox poll, no reload.
    const nav = receiver.page.getByTestId('open-friends');
    await expect(nav.locator('.rl-nav-badge')).toHaveText('1', { timeout: 20_000 });
    await expect(nav).toContainText('Запити в друзі: 1');
    await nav.click();
    const incoming = receiver.page.getByTestId('incoming');
    await expect(incoming).toContainText(tagOf(a.tag));
    await incoming.getByRole('button', { name: 'Прийняти' }).click();
    await expect(receiver.page.getByTestId('friend')).toContainText(tagOf(a.tag));
    await expect(nav.locator('.rl-nav-badge')).toHaveCount(0);

    // The sender's «Друзі» is still open and shows the friend by itself.
    await expect(sender.page.getByTestId('friend')).toContainText(tagOf(b.tag), {
      timeout: 20_000,
    });
  } finally {
    await sender.context.close();
    await receiver.context.close();
  }
});
