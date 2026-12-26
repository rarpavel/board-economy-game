/**
 * issue 110 decision 7: «Запросити» in a friend row opens a waiting room and invites the friend to it; the hub
 * inbox shows a friend's invite with «Не зараз». The local server has no database, so the friends and inbox API
 * are stubbed with page.route (the room itself is real).
 */
import { expect, test, type Route } from '@playwright/test';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE',
};
const reply = (route: Route, status: number, json: unknown): Promise<void> =>
  route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ status, json, headers: CORS });

test('«Запросити» opens a waiting room and sends the invite for it', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'uk-UA' });
  try {
    await context.addInitScript(() => localStorage.setItem('rollisle.session', 'e2e-token'));
    const page = await context.newPage();
    const invited: unknown[] = [];
    await page.route('**/api/inbox', (route) => reply(route, 200, { requests: [], invites: [] }));
    await page.route('**/api/friends', (route) =>
      reply(route, 200, {
        code: 'ABCD34',
        tag: 5,
        friends: [{ userId: 'u2', nick: 'Кіт', tag: 7, status: { kind: 'online' } }],
        incoming: [],
      }),
    );
    await page.route('**/api/friends/u2/invite', (route) => {
      if (route.request().method() === 'POST') invited.push(route.request().postDataJSON());
      return reply(route, 200, { id: 'AbCd123456' });
    });
    await page.goto('/');
    await page.getByTestId('open-friends').click();
    await page.getByTestId('invite-friend').click();
    await expect(page.getByTestId('cannot-join')).toHaveText('Запрошення надіслано: Кіт', {
      timeout: 15_000,
    });
    expect(invited).toHaveLength(1);
    expect(invited[0]).toMatchObject({ roomId: expect.any(String) });
  } finally {
    await context.close();
  }
});

test('the hub inbox shows a friend invite; «Не зараз» puts it away', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'uk-UA' });
  try {
    await context.addInitScript(() => localStorage.setItem('rollisle.session', 'e2e-token'));
    const page = await context.newPage();
    let dismissed = false;
    await page.route('**/api/inbox', (route) =>
      reply(route, 200, {
        requests: [],
        invites: dismissed
          ? []
          : [
              {
                id: 'AbCd123456',
                fromUserId: 'u2',
                nick: 'Кіт',
                tag: 7,
                code: 'ABCD34',
                expiresAt: '2099-01-01T00:00:00Z',
              },
            ],
      }),
    );
    await page.route('**/api/inbox/invites/AbCd123456/dismiss', (route) => {
      if (route.request().method() === 'POST') dismissed = true;
      return reply(route, 200, {});
    });
    await page.goto('/');
    await expect(page.getByTestId('inbox')).toContainText('Кіт #0007 кличе в кімнату');
    await page.getByRole('button', { name: 'Не зараз' }).click();
    await expect(page.getByTestId('inbox')).toHaveCount(0);
    expect(dismissed).toBe(true);
  } finally {
    await context.close();
  }
});
