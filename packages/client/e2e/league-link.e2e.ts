/**
 * issue 115 / 116: the weekly push opens `/league`; the app starts on «Друзі → Ліга» and the address goes back to `/`.
 * The league API is stubbed with page.route (no database locally).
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

test('/league opens the league tab, Esc goes to the hub', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    locale: 'uk-UA',
  });
  try {
    await context.addInitScript(() => localStorage.setItem('rollisle.session', 'e2e-token'));
    const page = await context.newPage();
    await page.route('**/api/friends', (route) =>
      reply(route, { code: 'ABCD34', tag: 5, friends: [], incoming: [] }),
    );
    await page.route('**/api/league?tab=*', (route) =>
      reply(route, {
        tab: 'week',
        rows: [{ userId: 'b', nick: 'Я', place: 1, me: true, points: 5, wins: 1, matches: 3 }],
        linkToCompete: false,
        resetsAt: new Date(Date.now() + 3 * 3_600_000).toISOString(),
      }),
    );
    await page.goto('/league');
    await expect(page.getByTestId('tab-league')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('league-row').first()).toContainText('5 очок');
    await expect(page).toHaveURL(/\/$/);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Як граємо?' })).toBeVisible();
  } finally {
    await context.close();
  }
});
