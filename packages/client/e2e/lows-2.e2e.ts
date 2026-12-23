/**
 * Scenario audit r2 group 6 L6 and group 5 L7 on a 360×640 phone (Ukrainian) and desktop (English): the refund
 * banner keeps «Зрозуміло» on the screen; the language step says «Обери мову», not «Торкнися». The items and
 * appearance API are stubbed (the local server has no database).
 */
import { expect, test, type Route } from '@playwright/test';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE',
};
const reply = (route: Route, json: unknown): Promise<void> =>
  route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ status: 200, json, headers: CORS });

const CASES = [
  {
    name: 'phone uk',
    viewport: { width: 360, height: 640 },
    locale: 'uk-UA',
    ok: 'Зрозуміло',
    hint: 'Обери мову, щоб продовжити',
  },
  {
    name: 'desktop en',
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    ok: 'Got it',
    hint: 'Choose a language to continue',
  },
] as const;

for (const c of CASES) {
  test(`refund banner and language hint (${c.name})`, async ({ browser }) => {
    const fresh = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      locale: c.locale,
      viewport: c.viewport,
    });
    try {
      const first = await fresh.newPage();
      await first.goto('/');
      await expect(first.getByText(c.hint)).toBeVisible();
      await first.screenshot({ path: test.info().outputPath(`lang-${c.viewport.width}.png`) });
    } finally {
      await fresh.close();
    }
    const context = await browser.newContext({ locale: c.locale, viewport: c.viewport });
    try {
      const page = await context.newPage();
      await context.addInitScript(() => localStorage.setItem('rollisle.session', 'e2e-token'));
      await page.route('**/api/items', (route) =>
        reply(route, { owned: [], wanted: [], refunded: ['skin.island'] }),
      );
      await page.route('**/api/profile/appearance', (route) => reply(route, { appearance: {} }));
      await page.goto('/');
      await page.getByTestId('open-skins').click();
      const banner = page.getByTestId('skins-refunded');
      await expect(banner).toBeVisible();
      const ok = page.getByTestId('skins-refunded-ok');
      await expect(ok).toHaveText(c.ok);
      const box = await ok.boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(c.viewport.width - 8);
      await page.screenshot({ path: test.info().outputPath(`refund-${c.viewport.width}.png`) });
    } finally {
      await context.close();
    }
  });
}
