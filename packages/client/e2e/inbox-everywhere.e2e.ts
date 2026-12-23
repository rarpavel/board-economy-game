/**
 * Scenario audit r1 group 4 M3: a friend's room invite showed only on «Грати». On «Друзі» (a whole page on a phone,
 * a panel from 768 px) the invite still shows, and «Приєднатися» is on top and takes the tap. The inbox is stubbed
 * (the local e2e server has no database).
 */
import { expect, test } from '@playwright/test';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST',
};

const INVITE = {
  id: 'AbCd123456',
  fromUserId: 'u1',
  nick: 'Марта',
  tag: 2631,
  code: 'ABCD34',
  expiresAt: '2099-01-01T00:00:00Z',
};

for (const viewport of [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1280, height: 800 },
]) {
  test(`${viewport.width}×${viewport.height}: the invite shows over «Друзі»`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport, hasTouch: viewport.width < 768 });
    try {
      await context.addInitScript(() => localStorage.setItem('rollisle.session', 'tok'));
      const page = await context.newPage();
      // No invite until «Друзі» is open: the hub's own banner must not be the one that shows it.
      let invites: (typeof INVITE)[] = [];
      await page.route('**/api/inbox', (route) =>
        route.request().method() === 'OPTIONS'
          ? route.fulfill({ status: 204, headers: CORS })
          : route.fulfill({ status: 200, headers: CORS, json: { requests: [], invites } }),
      );
      await page.goto('/');
      await expect(
        page.getByRole('heading', { level: 1 }).or(page.locator('.wordmark')).first(),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Друзі' }).first().click();
      await expect(page.getByRole('heading', { name: 'Друзі', level: 1 })).toBeVisible();
      invites = [INVITE];
      // A visibility change asks the inbox at once instead of waiting for the next poll.
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      const card = page.getByTestId('inbox');
      await expect(card).toContainText('Марта #2631 кличе в кімнату');
      const join = card.getByRole('button', { name: 'Приєднатися' });
      const b = await join.boundingBox();
      expect(b).not.toBeNull();
      if (b === null) return;
      expect(b.x + b.width).toBeLessThanOrEqual(viewport.width + 0.5);
      const onTop = await page.evaluate(
        ([x, y]) =>
          document.elementFromPoint(x ?? 0, y ?? 0)?.closest('[data-testid="inbox"]') !== null,
        [b.x + b.width / 2, b.y + b.height / 2],
      );
      expect(onTop).toBe(true);
    } finally {
      await context.close();
    }
  });
}
