/**
 * Spec §25 З730: «Зіграти ще раз разом» on the hub opens a room as big as the last one and invites the company. The
 * local server has no database, so the friends API is stubbed with page.route (the room itself is real).
 */
import { expect, test, type Page, type Route } from '@playwright/test';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE',
};
const reply = (route: Route, json: unknown): Promise<void> =>
  route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ status: 200, json, headers: CORS });

const FRIENDS = [
  { userId: 'u2', nick: 'Кіт' },
  { userId: 'u3', nick: 'Марко' },
];

async function hub(page: Page, invites: unknown[] = []): Promise<string[]> {
  await page.addInitScript(() => localStorage.setItem('rollisle.session', 'e2e-token'));
  const invited: string[] = [];
  await page.route('**/api/inbox', (route) => reply(route, { requests: [], invites }));
  await page.route('**/api/friends/company', (route) =>
    reply(route, { company: { seats: 3, friends: FRIENDS }, invite: null }),
  );
  await page.route('**/api/friends/*/invite', (route) => {
    if (route.request().method() === 'POST')
      invited.push(new URL(route.request().url()).pathname.split('/').at(-2) ?? '');
    return reply(route, { id: 'AbCd123456' });
  });
  await page.goto('/');
  return invited;
}

for (const [name, viewport] of [
  ['phone', { width: 390, height: 844 }],
  ['desktop', { width: 1366, height: 768 }],
] as const)
  test(`one tap on the hub gathers the company (${name})`, async ({ browser }) => {
    const context = await browser.newContext({ locale: 'uk-UA', viewport });
    try {
      const page = await context.newPage();
      const invited = await hub(page);
      const tile = page.getByRole('button', { name: 'Зіграти ще раз разом' });
      await expect(tile).toBeInViewport({ ratio: 1 });
      await expect(tile).toContainText('Кіт, Марко');
      await tile.click();
      await expect(page.getByTestId('cannot-join')).toHaveText('Запрошення надіслано: Кіт, Марко', {
        timeout: 15_000,
      });
      expect(invited.sort()).toEqual(['u2', 'u3']);
    } finally {
      await context.close();
    }
  });

test('small phone: the company is in view above the tab bar, «Що нового» goes under it', async ({
  browser,
}) => {
  const context = await browser.newContext({
    locale: 'uk-UA',
    viewport: { width: 360, height: 640 },
  });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem('rl.installAnswered', '1'));
    await page.route('**/api/auth/get-session', (route) =>
      reply(route, {
        session: { id: 's' },
        user: { id: 'u', name: 'Оля', isAnonymous: false, finishedMatches: 3 },
      }),
    );
    await page.route('**/api/me', (route) => reply(route, { policy: { nudges: true } }));
    await hub(page);
    await expect(page.getByTestId('news-card')).toBeVisible();
    const tile = await page.getByTestId('hub-company').boundingBox();
    const bar = await page.locator('.hub-tabbar').boundingBox();
    const news = await page.getByTestId('news-card').boundingBox();
    const bottom = (tile?.y ?? 0) + (tile?.height ?? 0);
    expect(bottom).toBeGreaterThan(0);
    expect(bottom).toBeLessThanOrEqual(bar?.y ?? 0);
    expect(news?.y ?? 0).toBeGreaterThanOrEqual(bottom);
  } finally {
    await context.close();
  }
});

test('a friend’s invite on the hub goes first', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'uk-UA' });
  try {
    const page = await context.newPage();
    await hub(page, [
      {
        id: 'AbCd123456',
        fromUserId: 'u2',
        nick: 'Кіт',
        tag: 7,
        code: 'ABCD34',
        expiresAt: '2099-01-01T00:00:00Z',
      },
    ]);
    await expect(page.getByTestId('inbox')).toBeVisible();
    await expect(page.getByTestId('hub-company')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
