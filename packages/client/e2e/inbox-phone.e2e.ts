/**
 * Scenario audit r1 group 4 L2: on a 390 px phone the hub's room invite card cut «Не зараз» at its right edge. Both
 * answers stay inside the card and the screen. The inbox is stubbed (the local e2e server has no database).
 */
import { expect, test } from '@playwright/test';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST',
};

for (const width of [360, 390]) {
  test(`${width} px: the invite card keeps «Приєднатися» and «Не зараз» on screen`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true });
    try {
      // A device with a session has an inbox; the token only has to exist, the inbox answer is stubbed.
      await context.addInitScript(() => localStorage.setItem('rollisle.session', 'tok'));
      const page = await context.newPage();
      await page.route('**/api/inbox', (route) =>
        route.request().method() === 'OPTIONS'
          ? route.fulfill({ status: 204, headers: CORS })
          : route.fulfill({
              status: 200,
              headers: CORS,
              json: {
                requests: [],
                invites: [
                  {
                    id: 'AbCd123456',
                    fromUserId: 'u1',
                    nick: 'Марта',
                    tag: 2631,
                    code: 'ABCD34',
                    expiresAt: '2099-01-01T00:00:00Z',
                  },
                ],
              },
            }),
      );
      await page.goto('/');
      const card = page.getByTestId('inbox');
      await expect(card).toContainText('Марта #2631 кличе в кімнату');
      const box = await card.boundingBox();
      for (const name of ['Приєднатися', 'Не зараз']) {
        const b = await card.getByRole('button', { name }).boundingBox();
        expect(b, name).not.toBeNull();
        if (b === null || box === null) continue;
        expect(b.x, name).toBeGreaterThanOrEqual(box.x - 0.5);
        expect(b.x + b.width, name).toBeLessThanOrEqual(Math.min(box.x + box.width, width) + 0.5);
      }
    } finally {
      await context.close();
    }
  });
}
