/**
 * Scenario audit r2 group 4 M-1: the waiting room lists friends; «Запросити» calls one into this room, not a new one.
 * Checked at 360×640 and on desktop, in Ukrainian and English. The local server has no database, so the friends API
 * is stubbed with page.route (the room itself is real).
 */
import { expect, test, type Route } from '@playwright/test';
import { openPlay } from './hub.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE',
};
const reply = (route: Route, status: number, json: unknown): Promise<void> =>
  route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ status, json, headers: CORS });

const CASES = [
  {
    name: 'phone uk',
    viewport: { width: 360, height: 640 },
    locale: 'uk-UA',
    create: 'Створити кімнату',
    sent: 'Запрошення надіслано',
  },
  {
    name: 'desktop en',
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    create: 'Create a room',
    sent: 'Invite sent',
  },
] as const;

for (const c of CASES) {
  test(`friends are called into this waiting room (${c.name})`, async ({ browser }) => {
    const context = await browser.newContext({ locale: c.locale, viewport: c.viewport });
    try {
      await context.addInitScript(() => localStorage.setItem('rollisle.session', 'e2e-token'));
      const page = await context.newPage();
      const invited: unknown[] = [];
      await page.route('**/api/inbox', (route) => reply(route, 200, { requests: [], invites: [] }));
      // Since #804 the waiting room asks GET /api/friends?room=…; a glob without the query does not match it.
      await page.route(/\/api\/friends(\?.*)?$/, (route) =>
        reply(route, 200, {
          code: 'ABCD34',
          tag: 5,
          friends: [
            { userId: 'u2', nick: 'Соломія_Довгонікова', tag: 7, status: { kind: 'online' } },
            { userId: 'u3', nick: 'Юрко', tag: 8, status: { kind: 'inMatch', minutes: 5 } },
          ],
          incoming: [],
        }),
      );
      await page.route('**/api/friends/u2/invite', (route) => {
        if (route.request().method() === 'POST') invited.push(route.request().postDataJSON());
        return reply(route, 200, { id: 'AbCd123456' });
      });
      await page.goto('/');
      await openPlay(page);
      await page.getByRole('button', { name: c.create }).click();
      const list = page.getByTestId('room-friends');
      await expect(list).toBeVisible({ timeout: 15_000 });
      // A friend in a match is not offered.
      await expect(list.locator('[data-friend]')).toHaveCount(1);
      const invite = list.locator('[data-friend="u2"]').getByTestId('room-friend-invite');
      await invite.scrollIntoViewIfNeeded();
      const box = await invite.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(c.viewport.width);
      await page.screenshot({
        path: test.info().outputPath(`room-friends-${c.viewport.width}.png`),
      });
      await invite.click();
      await expect(
        list.locator('[data-friend="u2"]').getByTestId('room-friend-invited'),
      ).toHaveText(c.sent);
      expect(invited).toHaveLength(1);
      expect(invited[0]).toMatchObject({ roomId: expect.any(String) });
      await page.screenshot({
        path: test.info().outputPath(`room-friends-sent-${c.viewport.width}.png`),
      });
    } finally {
      await context.close();
    }
  });
}
