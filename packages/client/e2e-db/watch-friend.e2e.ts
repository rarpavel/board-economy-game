/**
 * Spec §25 З930, two browsers on the server with Postgres: the host lets friends watch, a friend opens the match from
 * «Друзі» and sees the board live, the table sees one watcher; the host turns it off and the friend's screen says so.
 */
import { expect, test, type APIRequestContext } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { DB_SERVER_PORT } from '../playwright.db.config.ts';

const API = `http://127.0.0.1:${DB_SERVER_PORT}`;

interface Guest {
  readonly token: string;
  readonly code: string;
}

async function guest(own: APIRequestContext): Promise<Guest> {
  const r = await own.post(`${API}/api/auth/sign-in/anonymous`);
  const token = ((await r.json()) as { token: string }).token;
  const view = await own.get(`${API}/api/friends`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return { token, code: ((await view.json()) as { code: string }).code };
}

for (const [width, height] of [
  [390, 844],
  [844, 390],
  [1280, 720],
] as const) {
  test(`${width}×${height}: a friend watches the match and the table knows`, async ({
    browser,
    playwright,
  }) => {
    test.setTimeout(150_000);
    const [ra, rb] = [await playwright.request.newContext(), await playwright.request.newContext()];
    const [host, friend] = [await guest(ra), await guest(rb)];
    const as = (g: Guest) => ({ headers: { Authorization: `Bearer ${g.token}` } });
    const asked = await rb.post(`${API}/api/friends/requests`, {
      ...as(friend),
      data: { source: 'code', code: host.code },
    });
    expect(await asked.text()).toContain('sent');
    const { incoming } = (await (await ra.get(`${API}/api/friends`, as(host))).json()) as {
      incoming: { id: string }[];
    };
    const id = incoming[0]?.id ?? '';
    expect((await ra.post(`${API}/api/friends/requests/${id}/accept`, as(host))).ok()).toBe(true);

    const open = async (g: Guest) => {
      const context = await browser.newContext({ viewport: { width, height } });
      await context.addInitScript((t) => localStorage.setItem('rollisle.session', t), g.token);
      const page = await context.newPage();
      page.setDefaultTimeout(20_000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.goto('/');
      return { context, page, errors };
    };
    const [a, b] = [await open(host), await open(friend)];
    try {
      await openPlay(a.page);
      await a.page.getByRole('button', { name: 'Місця −' }).click();
      await a.page.getByRole('button', { name: 'Створити кімнату' }).click();
      const allow = a.page.getByTestId('watch-switch');
      await expect(allow).not.toBeChecked();
      await a.page.getByTestId('watch-allow').locator('label').click();
      await expect(allow).toBeChecked();
      await expect(a.page.getByTestId('watch-count')).toHaveText('Зараз дивляться: 0');
      await a.page.screenshot({ path: test.info().outputPath('room.png') });
      await a.page.getByRole('button', { name: 'Старт' }).click();
      await a.page.locator('.role-card').first().click({ timeout: 20_000 });

      await b.page.getByTestId('open-friends').click();
      await b.page.getByTestId('watch-friend').click({ timeout: 30_000 });
      const watch = b.page.getByTestId('watch');
      await expect(watch.locator('canvas')).toBeVisible({ timeout: 20_000 });
      await expect(watch.getByTestId('player')).toHaveCount(3);
      await expect(watch.locator('.replay-log li').first()).toBeVisible({ timeout: 40_000 });
      await expect(a.page.getByTestId('watch-badge')).toHaveText('1');
      await b.page.screenshot({ path: test.info().outputPath('watch.png') });
      await a.page.screenshot({ path: test.info().outputPath('table.png') });
      expect(await watch.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);

      await a.page.getByTestId('menu-open').click();
      const menu = a.page.getByTestId('match-menu');
      await expect(menu.getByTestId('watch-count')).toHaveText('Зараз дивляться: 1');
      await a.page.screenshot({ path: test.info().outputPath('menu.png') });
      await menu.getByTestId('watch-allow').locator('label').click();
      await expect(b.page.getByTestId('watch-line')).toHaveText('Перегляд закінчився');
      await expect(a.page.getByTestId('watch-badge')).toHaveCount(0);

      await b.page.keyboard.press('Escape');
      await expect(watch).toHaveCount(0);
      await expect(b.page.getByTestId('friend-list')).toBeVisible();
      expect([...a.errors, ...b.errors]).toEqual([]);
    } finally {
      await a.context.close();
      await b.context.close();
      await ra.dispose();
      await rb.dispose();
    }
  });
}
