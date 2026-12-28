/**
 * Spec §25 З800: after the first finished match a phone's hub offers to put the game on the screen, and «Грати» stays
 * in view above the tab bar; the answer is remembered. The browser's own dialog cannot be driven from a test, so its
 * event is sent by hand; the hub's session is stubbed as a player with one finished match.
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

const SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';

async function openHub(page: Page, finishedMatches: number): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('rollisle.session', 'e2e-token'));
  await page.route('**/api/auth/get-session', (r) =>
    reply(r, {
      session: { id: 's' },
      user: { id: 'u', name: 'Марко', isAnonymous: true, finishedMatches },
    }),
  );
  await page.route('**/api/me', (r) => reply(r, { policy: { nudges: true } }));
  await page.route('**/api/inbox', (r) => reply(r, { requests: [], invites: [] }));
  await page.goto('/');
  await expect(page.getByTestId('hub-play')).toBeVisible();
}

const offer = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => {
        document.documentElement.dataset['prompted'] = '1';
        return Promise.resolve();
      },
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
    });
    window.dispatchEvent(e);
  });

for (const [name, userAgent] of [
  ['Android', null],
  ['iPhone', SAFARI],
] as const)
  test(`${name}: the hub offers to install once, «Грати» stays in view`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 360, height: 640 },
      locale: 'uk-UA',
      ...(userAgent === null ? {} : { userAgent }),
    });
    try {
      const page = await context.newPage();
      await openHub(page, 1);
      if (userAgent === null) await offer(page);
      const card = page.getByTestId('install-card');
      await expect(card).toBeVisible();
      const hero = await page.getByTestId('hub-play').boundingBox();
      const bar = await page.locator('.hub-tabbar').boundingBox();
      expect((hero?.y ?? 0) + (hero?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);

      await page.getByTestId('install-add').click();
      if (userAgent === null) {
        await expect(page.locator('html')).toHaveAttribute('data-prompted', '1');
      } else {
        const steps = page.getByTestId('install-steps');
        await expect(steps.getByRole('listitem')).toHaveCount(2);
        await expect(steps).toBeInViewport({ ratio: 1 });
        await steps.getByRole('button', { name: 'Зрозуміло' }).click();
      }
      await expect(card).toBeHidden();

      await page.reload();
      await expect(page.getByTestId('hub-play')).toBeVisible();
      if (userAgent === null) await offer(page);
      await expect(card).toBeHidden();
    } finally {
      await context.close();
    }
  });

test('a newcomer is not asked', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  try {
    const page = await context.newPage();
    await openHub(page, 0);
    await offer(page);
    // The solo clock line of a newcomer: the session has answered.
    await page.getByTestId('hub-play').click();
    await expect(page.getByTestId('solo-limit')).toContainText('50');
    await expect(page.getByTestId('install-card')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
