/**
 * Issue 110 (spec 110-friends, client e2e with two browser contexts) against the server with Postgres: one guest adds
 * the other by code, the other accepts, both see each other in «Друзі» as online; then the second turns off
 * «Показувати, що я в мережі» in Settings and the first no longer sees «у мережі» next to them.
 */
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { DB_SERVER_PORT } from '../playwright.db.config.ts';

const API = `http://127.0.0.1:${DB_SERVER_PORT}`;

interface Me {
  readonly token: string;
  readonly code: string;
  readonly tag: number;
}

async function open(
  browser: Browser,
  token: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  await context.addInitScript((t) => localStorage.setItem('rollisle.session', t), token);
  const page = await context.newPage();
  await page.goto('/');
  await page.getByTestId('open-friends').click();
  await expect(page.getByRole('heading', { name: 'Друзі' })).toBeVisible();
  return { context, page };
}

const tagOf = (tag: number): string => `#${String(tag).padStart(4, '0')}`;

test('two guests become friends by code; «в мережі» follows the setting', async ({
  browser,
  playwright,
}) => {
  // Each guest from its own request context: a session cookie kept from the last sign-in would be reused.
  const guest = async (): Promise<Me> => {
    const own = await playwright.request.newContext();
    try {
      const r = await own.post(`${API}/api/auth/sign-in/anonymous`);
      expect(r.ok()).toBe(true);
      const token = ((await r.json()) as { token: string }).token;
      const view = await own.get(`${API}/api/friends`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(view.ok()).toBe(true);
      const { code, tag } = (await view.json()) as { code: string; tag: number };
      return { token, code, tag };
    } finally {
      await own.dispose();
    }
  };
  const [a, b] = [await guest(), await guest()];
  const first = await open(browser, a.token);
  const second = await open(browser, b.token);
  try {
    await expect(first.page.getByTestId('my-code')).toHaveText(a.code);
    await first.page.getByTestId('friend-code').fill(b.code);
    await first.page.getByRole('button', { name: 'Додати', exact: true }).click();
    await expect(first.page.getByTestId('friend-line')).toHaveText('Запит надіслано');

    // The request reaches the other screen on its next load.
    await second.page.reload();
    await second.page.getByTestId('open-friends').click();
    const incoming = second.page.getByTestId('incoming');
    await expect(incoming).toContainText(tagOf(a.tag));
    await incoming.getByRole('button', { name: 'Прийняти' }).click();
    await expect(second.page.getByTestId('friend')).toContainText(tagOf(a.tag));
    await expect(second.page.getByTestId('friend')).toContainText('у мережі');

    await first.page.reload();
    await first.page.getByTestId('open-friends').click();
    await expect(first.page.getByTestId('friend')).toContainText(tagOf(b.tag));
    await expect(first.page.getByTestId('friend')).toContainText('у мережі');

    // The second turns the status off in Settings; the first sees no status for them.
    await second.page.keyboard.press('Escape');
    await second.page.getByTestId('open-settings').click();
    const toggle = second.page.getByRole('switch', { name: 'Показувати, що я в мережі' });
    await expect(toggle).toBeChecked();
    // The box follows the server's answer, not the click, so click and wait for it. The switch input is visually
    // hidden; the whole row is its label (as in e2e/left-hand.e2e.ts).
    await second.page.getByTestId('online-setting').click();
    await expect(toggle).not.toBeChecked();
    await expect(async () => {
      const r = await playwright.request.newContext();
      try {
        const got = await r.get(`${API}/api/profile/show-online`, {
          headers: { Authorization: `Bearer ${b.token}` },
        });
        expect(await got.json()).toEqual({ show: false });
      } finally {
        await r.dispose();
      }
    }).toPass({ timeout: 10_000 });

    await first.page.reload();
    await first.page.getByTestId('open-friends').click();
    await expect(first.page.getByTestId('friend')).toContainText(tagOf(b.tag));
    await expect(first.page.getByTestId('friend')).not.toContainText('у мережі');
  } finally {
    await first.context.close();
    await second.context.close();
  }
});
