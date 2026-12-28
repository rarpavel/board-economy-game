/**
 * Spec §25 З720: a returning player's hub says what is new under «Грати», which stays in view above the tab bar; one
 * tap opens the screen, «Зрозуміло» closes the card for good. The session is stubbed as one with finished matches.
 */
import { expect, test, type Page, type Route } from '@playwright/test';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE',
  'Access-Control-Expose-Headers': 'set-auth-token',
};
const reply = (route: Route, json: unknown): Promise<void> =>
  route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ status: 200, json, headers: CORS });

async function openHub(page: Page): Promise<void> {
  // The browser's own install offer goes first (З800): answered already.
  await page.addInitScript(() => {
    localStorage.setItem('rollisle.session', 'e2e-token');
    localStorage.setItem('rl.installAnswered', '1');
  });
  await page.route('**/api/auth/get-session', (r) =>
    reply(r, {
      session: { id: 's' },
      user: { id: 'u', name: 'Марко', isAnonymous: false, finishedMatches: 3 },
    }),
  );
  await page.route('**/api/me', (r) => reply(r, { policy: { nudges: true } }));
  await page.route('**/api/inbox', (r) => reply(r, { requests: [], invites: [] }));
  await page.goto('/');
}

for (const [name, viewport] of [
  ['small phone', { width: 360, height: 640 }],
  ['laptop', { width: 1366, height: 657 }],
] as const)
  test(`${name}: what is new, one tap away, under «Грати»`, async ({ browser }) => {
    const context = await browser.newContext({ viewport, locale: 'uk-UA' });
    try {
      const page = await context.newPage();
      await openHub(page);
      const card = page.getByTestId('news-card');
      await expect(card.getByRole('listitem')).toHaveCount(3);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
      if (name === 'small phone') {
        const hero = await page.getByTestId('hub-play').boundingBox();
        const bar = await page.locator('.hub-tabbar').boundingBox();
        expect((hero?.y ?? 0) + (hero?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
        expect((await card.boundingBox())?.y ?? 0).toBeGreaterThan(hero?.y ?? 0);
      }

      await page.getByTestId('news-skins').click();
      await expect(page.getByRole('heading', { level: 1, name: 'Скіни' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(card.getByRole('listitem')).toHaveCount(2);
      if (name === 'laptop')
        await expect(card.getByRole('heading', { name: 'Що нового' })).toBeFocused();

      await page.getByTestId('news-ok').click();
      await expect(card).toBeHidden();
      await page.reload();
      // The solo clock of a player with matches: the session has answered.
      if (name === 'small phone') await page.getByTestId('hub-play').click();
      await expect(page.getByTestId('solo-limit-value')).toBeVisible();
      await expect(card).toHaveCount(0);
    } finally {
      await context.close();
    }
  });
