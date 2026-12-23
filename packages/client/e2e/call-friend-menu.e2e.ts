/**
 * Scenario audit r1 group 4 H1: the host looked for «Покликати друга» in «☰» first and it was not there. The match menu
 * now lists the bot seats a friend can take, with how long the link works, and copies the same link as the bot card.
 * The local server has no database, so the invites API is stubbed (as in call-friend.e2e.ts).
 */
import { expect, test, type Route } from '@playwright/test';
import { openPlay } from './hub.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST',
};
const reply = (route: Route, status: number, json: unknown): Promise<void> =>
  route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ status, json, headers: CORS });

test('«☰» has «Покликати друга» for a bot seat and copies its link', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    locale: 'uk-UA',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  try {
    await context.addInitScript(() =>
      Object.defineProperty(Navigator.prototype, 'share', { value: undefined }),
    );
    const page = await context.newPage();
    let asked: unknown = null;
    await page.route('**/api/invites', (route) => {
      if (route.request().method() === 'POST') asked = route.request().postDataJSON();
      return reply(route, 200, { id: 'MeNu123456', path: '/c/MeNu123456' });
    });
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByTestId('set-notimers').click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page
      .locator('.role-card')
      .first()
      .click({ timeout: 15_000 })
      .catch(() => undefined);
    await page.getByTestId('match').getAttribute('data-seat', { timeout: 20_000 });

    await page.getByTestId('menu-open').click();
    const section = page.getByTestId('menu-call');
    await expect(section).toContainText(
      'Друг може сісти на місце бота, доки не минула половина часу партії',
    );
    const seat = section.getByTestId('menu-call-friend').first();
    await expect(seat).toHaveText(/^Замість: /);
    await seat.click();
    await expect(page.getByTestId('toast')).toContainText('Посилання скопійовано');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/c\/MeNu123456$/);
    expect(asked).toMatchObject({ kind: 'call_friend' });
  } finally {
    await context.close();
  }
});
