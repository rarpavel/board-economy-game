/**
 * «Реванш разом» (D19, issue 99): a friend who opens the link waits on its own screen while the match runs, and lands
 * on the hub with «Запрошення вже недійсне» when there is no rematch for them. The local server has no database, so
 * the invites API is stubbed with page.route (the room side is covered by the server's rematch-together tests).
 */
import { expect, test, type Route } from '@playwright/test';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST',
};
const reply = (route: Route, status: number, json: unknown): Promise<void> =>
  route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ status, json, headers: CORS });

test('a rematch link waits for the match, then a gone rematch lands on the hub', async ({
  browser,
}) => {
  const context = await browser.newContext({ locale: 'uk-UA' });
  try {
    const page = await context.newPage();
    let polls = 0;
    await page.route('**/api/invites/AbCd123456', (route) =>
      reply(route, 200, { kind: 'rematch', matchId: 'abc_123' }),
    );
    await page.route('**/api/invites/AbCd123456/rematch', (route) => {
      if (route.request().method() === 'GET') polls += 1;
      return reply(route, 200, { status: polls < 1 ? 'waiting' : 'gone' });
    });
    await page.goto('/c/AbCd123456');
    await expect(page.getByTestId('rematch-wait')).toContainText('Ти зіграєш у реванші', {
      timeout: 15_000,
    });
    await expect(page.getByTestId('notice')).toHaveText(
      'Запрошення вже недійсне: місце зайняте або партія пішла далі',
      { timeout: 15_000 },
    );
    await expect(page).toHaveURL(/\/$/);
  } finally {
    await context.close();
  }
});
