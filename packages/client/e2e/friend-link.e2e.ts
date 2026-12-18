/** issue 110 decision 4: a shared `/f/{code}` link opens «Друзі» with the code filled and sends it as a link. */
import { expect, test, type Route } from '@playwright/test';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST',
};
const reply = (route: Route, json: unknown): Promise<void> =>
  route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ status: 200, json, headers: CORS });

test('a friend link fills the code; «Додати» sends it with source link', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'uk-UA' });
  try {
    await context.addInitScript(() => localStorage.setItem('rollisle.session', 'e2e-token'));
    const page = await context.newPage();
    let sent: unknown = null;
    await page.route('**/api/friends', (route) =>
      reply(route, { code: 'QRTY79', tag: 5, friends: [], incoming: [] }),
    );
    await page.route('**/api/friends/requests', (route) => {
      if (route.request().method() === 'POST') sent = route.request().postDataJSON();
      return reply(route, { ok: 'sent' });
    });
    await page.goto('/f/abcd34');
    await expect(page.getByTestId('friend-code')).toHaveValue('ABCD34');
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole('button', { name: 'Додати', exact: true }).click();
    await expect(page.getByTestId('friend-line')).toHaveText('Запит надіслано');
    expect(sent).toEqual({ source: 'link', code: 'ABCD34' });
  } finally {
    await context.close();
  }
});
