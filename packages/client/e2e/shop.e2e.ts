/**
 * issue 237 / 119: the provider sends the buyer back to `/shop/checkout/{id}`. The local server has no database, so
 * `GET /api/purchases/{id}` and the wardrobe are stubbed with page.route: «Чекаємо підтвердження оплати» while the
 * checkout is open, «Скін твій» once paid, «Обрати зараз» opens «Скіни». The full purchase with BILLING_FAKE=1 waits
 * for a paid catalogue item and a non-guest session in e2e.
 */
import { expect, test, type Route } from '@playwright/test';

/** The API is on another origin: answer the preflight and allow the page's origin. */
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT',
};
const reply = (route: Route, status: number, json: unknown): Promise<void> =>
  route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ status, json, headers: CORS });

const ID = '0b7f4d6e-3a52-4c1e-9f0a-6d2b8c4e1a77';

test('Checkout return: waiting, then paid, then «Обрати зараз» opens Skins', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    locale: 'uk-UA',
  });
  try {
    await context.addInitScript(() => localStorage.setItem('rollisle.session', 'e2e-token'));
    const page = await context.newPage();
    let status = 'open';
    await page.route(`**/api/purchases/${ID}`, (route) =>
      reply(route, 200, { status, itemId: 'skin.ua' }),
    );
    await page.route('**/api/items', (route) => reply(route, 200, { owned: [], wanted: [] }));
    await page.route('**/api/profile/appearance', (route) => reply(route, 200, { appearance: {} }));
    await page.goto(`/shop/checkout/${ID}`);
    const checkout = page.getByTestId('checkout');
    await expect(checkout).toContainText('Чекаємо підтвердження оплати');

    status = 'paid';
    await expect(checkout).toHaveAttribute('data-phase', 'paid', { timeout: 10_000 });
    await expect(checkout).toContainText('Скін твій');

    await page.getByTestId('checkout-choose').click();
    await expect(page.getByTestId('skins')).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Як граємо?' })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('Skins from the hub: three tabs and the list', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    locale: 'uk-UA',
  });
  try {
    await context.addInitScript(() => localStorage.setItem('rollisle.session', 'e2e-token'));
    const page = await context.newPage();
    await page.route('**/api/items', (route) => reply(route, 200, { owned: [], wanted: [] }));
    await page.route('**/api/profile/appearance', (route) => reply(route, 200, { appearance: {} }));
    await page.goto('/');
    await page.getByTestId('open-skins').click();
    await expect(page.getByRole('heading', { name: 'Скіни' })).toBeVisible();
    await expect(page.getByTestId('skins-list')).toBeVisible();
    await expect(page.getByRole('tab')).toHaveCount(3);
  } finally {
    await context.close();
  }
});
