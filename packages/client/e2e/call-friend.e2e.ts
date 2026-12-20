/**
 * issue 99 «Покликати друга»: a bot's avatar menu gives a one-time link that is copied; a used `/c/` link lands on the
 * hub with «Запрошення вже недійсне». The local server has no database, so the invites API is stubbed with page.route
 * (the room side is covered by the server's match-room.call-friend tests).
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

test('a bot seat menu copies a «Покликати друга» link', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    locale: 'uk-UA',
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  try {
    // Desktop browsers without the share sheet copy the link.
    await context.addInitScript(() =>
      Object.defineProperty(Navigator.prototype, 'share', { value: undefined }),
    );
    const page = await context.newPage();
    let asked: unknown = null;
    await page.route('**/api/invites', (route) => {
      if (route.request().method() === 'POST') asked = route.request().postDataJSON();
      return reply(route, 200, { id: 'AbCd123456', path: '/c/AbCd123456' });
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

    const me = await page.getByTestId('match').getAttribute('data-seat', { timeout: 20_000 });
    const bot = page
      .locator(`[data-testid=player][data-control=bot]:not([data-seat="${me}"])`)
      .first();
    await bot.locator('.avatar-menu').click({ timeout: 20_000 });
    await bot.getByTestId('call-friend').click();
    await expect(page.getByTestId('toast')).toContainText('Посилання скопійовано');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/c\/AbCd123456$/);
    expect(asked).toMatchObject({
      kind: 'call_friend',
      seat: Number(await bot.getAttribute('data-seat')),
    });
  } finally {
    await context.close();
  }
});

test('a used «Покликати друга» link lands on the hub with its notice', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'uk-UA' });
  try {
    const page = await context.newPage();
    await page.route('**/api/invites/AbCd123456', (route) => reply(route, 404, {}));
    await page.goto('/c/AbCd123456');
    await expect(page.getByTestId('notice')).toHaveText(
      'Запрошення вже недійсне: місце зайняте або партія пішла далі',
    );
    await expect(page).toHaveURL(/\/$/);
  } finally {
    await context.close();
  }
});
