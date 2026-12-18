/**
 * issue 110 / 116 part 4: «Друзі» from the hub. The local server has no database, so the friends API is stubbed with
 * page.route: the list shows online first, «Додати» sends the code, a refusal shows its line, Esc goes back.
 */
import { expect, test, type Route } from '@playwright/test';

/** The API is on another origin: answer the preflight and allow the page's origin. */
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE',
};
const reply = (route: Route, status: number, json: unknown): Promise<void> =>
  route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ status, json, headers: CORS });

test('Friends: list, add by code with a refusal line, Esc back to the hub', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    locale: 'uk-UA',
  });
  try {
    // The guest token appears on the first room; the friends screen only needs one to send.
    await context.addInitScript(() => localStorage.setItem('rollisle.session', 'e2e-token'));
    const page = await context.newPage();
    await page.route('**/api/friends', (route) =>
      reply(route, 200, {
        code: 'ABCD34',
        tag: 5,
        friends: [
          { userId: 'u1', nick: 'Лис', tag: 1, status: { kind: 'lastSeen', days: 2 } },
          { userId: 'u2', nick: 'Кіт', tag: 7, status: { kind: 'online' } },
        ],
        incoming: [],
      }),
    );
    await page.route('**/api/friends/requests', (route) =>
      reply(route, 409, { refused: 'notFound' }),
    );
    await page.goto('/');
    await page.getByTestId('open-friends').click();
    await expect(page.getByRole('heading', { name: 'Друзі' })).toBeVisible();
    await expect(page.getByTestId('friend').first()).toContainText('Кіт #0007');
    await expect(page.getByTestId('my-code')).toHaveText('ABCD34');

    await page.getByTestId('friend-code').fill('xyzq79');
    await page.getByRole('button', { name: 'Додати', exact: true }).click();
    await expect(page.getByTestId('friend-line')).toHaveText('Такого коду немає');

    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Як граємо?' })).toBeVisible();
  } finally {
    await context.close();
  }
});
