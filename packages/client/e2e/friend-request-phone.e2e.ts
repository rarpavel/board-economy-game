/**
 * Scenario audit r2 group 4 M-3: on a phone «Прийняти», «Відхилити» and «…» squeezed the nick of a friend request to
 * one letter a line («Назар #7735» in ten lines at 390 px). The nick now reads on one line, the buttons under it.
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

for (const viewport of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]) {
  test(`a friend request names its sender on a ${viewport.width} px phone`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
    try {
      await context.addInitScript(() => localStorage.setItem('rollisle.session', 'e2e-token'));
      const page = await context.newPage();
      await page.route('**/api/friends', (route) =>
        reply(route, {
          code: 'QRTY79',
          tag: 5,
          friends: [],
          incoming: [
            {
              id: '0b6c1f0e-4a57-4d2e-9a4c-2f1e8e4c1a01',
              fromUserId: 'u-nazar',
              nick: 'Назар',
              tag: 7735,
              source: 'code',
              createdAt: '2026-12-23T12:00:00.000Z',
            },
          ],
        }),
      );
      await page.route('**/api/friends/recent', (route) => reply(route, { players: [] }));
      await page.goto('/');
      await page.getByTestId('open-friends').click();
      const row = page.getByTestId('incoming').locator('.fr-row');
      await expect(row).toHaveCount(1);
      const nick = row.locator('.fr-nick');
      await expect(nick).toHaveText('Назар #7735');
      const box = await nick.boundingBox();
      expect(box).not.toBeNull();
      if (box === null) return;
      // One line of text, not a column of letters.
      expect(box.height).toBeLessThan(40);
      for (const name of ['Прийняти', 'Відхилити']) {
        const b = await row.getByRole('button', { name, exact: true }).boundingBox();
        expect(b, name).not.toBeNull();
        if (b === null) continue;
        expect(b.x + b.width, `${name} right`).toBeLessThanOrEqual(viewport.width);
      }
    } finally {
      await context.close();
    }
  });
}
