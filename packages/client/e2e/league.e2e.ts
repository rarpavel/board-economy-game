/**
 * issue 115: «Ліга» on the friends screen and the Monday summary in the hub. The local server has no database, so the
 * league API is stubbed with page.route.
 */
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

test('League: the week table with the countdown, all time, and the summary card once', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    locale: 'uk-UA',
  });
  try {
    await context.addInitScript(() => localStorage.setItem('rollisle.session', 'e2e-token'));
    const page = await context.newPage();
    let seen: unknown = null;
    await page.route('**/api/league/summary', (route) =>
      reply(route, {
        card: { week: '2026-W51', top3: false, place: null, points: null, matches: 3 },
      }),
    );
    await page.route('**/api/league/summary/seen', (route) => {
      if (route.request().method() === 'POST') seen = route.request().postDataJSON();
      return reply(route, { seen: true });
    });
    await page.route('**/api/friends', (route) =>
      reply(route, { code: 'ABCD34', tag: 5, friends: [], incoming: [] }),
    );
    await page.route('**/api/league?tab=*', (route) => {
      const all = route.request().url().endsWith('tab=all');
      return reply(route, {
        tab: all ? 'all' : 'week',
        rows: [
          {
            userId: 'a',
            nick: 'Кіт',
            place: 1,
            me: false,
            points: all ? 4 : 9,
            wins: 4,
            matches: 7,
          },
          { userId: 'b', nick: 'Я', place: 2, me: true, points: all ? 1 : 5, wins: 1, matches: 3 },
        ],
        linkToCompete: false,
        resetsAt: all
          ? null
          : new Date(Date.now() + (2 * 24 + 4) * 3_600_000 + 60_000).toISOString(),
      });
    });
    await page.goto('/');
    await expect(page.getByTestId('league-summary')).toContainText('Партій у лізі за тиждень: 3');
    await page.getByTestId('league-summary').getByRole('button', { name: 'Зрозуміло' }).click();
    await expect(page.getByTestId('league-summary')).toHaveCount(0);
    expect(seen).toEqual({ week: '2026-W51' });

    await page.getByTestId('open-friends').click();
    await page.getByTestId('tab-league').click();
    await expect(page.getByTestId('league-resets')).toHaveText('До скидання 2 д 4 год');
    await expect(page.getByTestId('league-row').first()).toContainText('9 очок');
    await page.getByRole('tab', { name: 'Весь час' }).click();
    await expect(page.getByTestId('league-row').first()).toContainText('4 перемоги · 7 партій');
  } finally {
    await context.close();
  }
});
