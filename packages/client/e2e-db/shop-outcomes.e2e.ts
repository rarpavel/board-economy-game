/**
 * @shop issue 237 (spec 129 part A): the other ends of a web purchase against the stand-in server, after `shop.e2e.ts`
 * covered «guest → link → pay». An account (a guest that linked an email) opens the fake provider's page and:
 * fails → «Оплата не пройшла. Гроші не списано»; cancels → back to «Скіни» with no message; comes back before the
 * confirmation → «Оплата ще обробляється» past 30 s, then the confirmation lands and the skin is theirs; pays, then is
 * refunded → the skin is for sale again.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { DB_SERVER_PORT } from '../playwright.db.config.ts';

const API = `http://127.0.0.1:${DB_SERVER_PORT}`;

/** A fresh account the way the client makes one: a guest links an address with the emailed code. */
async function accountToken(
  newRequest: () => Promise<APIRequestContext>,
  request: APIRequestContext,
): Promise<string> {
  // Its own request context: a session cookie kept from another sign-in would be reused.
  const own = await newRequest();
  let token: string;
  try {
    const r = await own.post(`${API}/api/auth/sign-in/anonymous`);
    expect(r.ok()).toBe(true);
    token = ((await r.json()) as { token: string }).token;
  } finally {
    await own.dispose();
  }
  const email = `e2e-out-${Date.now()}-${Math.floor(performance.now())}@example.com`;
  const auth = { Authorization: `Bearer ${token}` };
  expect(
    (await request.post(`${API}/api/account/link-email`, { headers: auth, data: { email } })).ok(),
  ).toBe(true);
  let otp = '';
  await expect(async () => {
    const r = await request.get(`${API}/dev/last-email-code?email=${encodeURIComponent(email)}`);
    expect(r.ok()).toBe(true);
    otp = ((await r.json()) as { code: string }).code;
  }).toPass({ timeout: 10_000 });
  const linked = await request.post(`${API}/api/account/link-email/verify`, {
    headers: auth,
    data: { email, otp },
  });
  expect(await linked.json()).toEqual({ result: 'linked' });
  return token;
}

const testRow = (page: Page) => page.getByRole('listitem').filter({ hasText: 'skin.test' });

/** «Скіни» → buy the test skin → waiver → «Оплатити» → the fake provider's page; returns its URL. */
async function toFakeCheckout(page: Page, token: string): Promise<string> {
  await page.addInitScript((t) => localStorage.setItem('rollisle.session', t), token);
  await page.goto('/');
  await page.getByTestId('open-skins').click();
  await testRow(page).getByTestId('skin-buy').click();
  await page.getByTestId('buy-waiver').check();
  await page.getByTestId('buy-pay').click();
  await page.waitForURL(/\/dev\/fake-checkout\//);
  return page.url();
}

test.use({ viewport: { width: 360, height: 640 } });

test('@shop a failed payment: «Оплата не пройшла. Гроші не списано», then «Спробувати ще»', async ({
  page,
  playwright,
  request,
}) => {
  const token = await accountToken(() => playwright.request.newContext(), request);
  await toFakeCheckout(page, token);
  await page.getByTestId('fake-fail').click();
  await page.waitForURL(/\/shop\/checkout\//);
  const checkout = page.getByTestId('checkout');
  await expect(checkout).toHaveAttribute('data-phase', 'failed', { timeout: 20_000 });
  await expect(page.getByRole('alert')).toHaveText('Оплата не пройшла. Гроші не списано');
  await page.getByTestId('checkout-retry').click();
  await expect(page.getByTestId('skins')).toBeVisible();
  await expect(testRow(page).getByTestId('skin-buy')).toBeVisible();
});

test('@shop a cancelled payment goes back to «Скіни» with no message', async ({
  page,
  playwright,
  request,
}) => {
  const token = await accountToken(() => playwright.request.newContext(), request);
  await toFakeCheckout(page, token);
  await page.getByTestId('fake-cancel').click();
  await expect(page.getByTestId('skins')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(testRow(page).getByTestId('skin-buy')).toBeVisible();
});

test('@shop a slow confirmation: «Оплата ще обробляється», then the skin appears', async ({
  page,
  playwright,
  request,
}) => {
  const token = await accountToken(() => playwright.request.newContext(), request);
  // The page's clock is driven by hand past the 30 s of decision 6; requests stay real.
  await page.clock.install();
  const fakeUrl = await toFakeCheckout(page, token);
  await page.getByTestId('fake-return').click();
  await page.waitForURL(/\/shop\/checkout\//);
  const checkout = page.getByTestId('checkout');
  await expect(checkout).toHaveAttribute('data-phase', 'waiting');
  await page.clock.fastForward(31_000);
  await expect(checkout).toHaveAttribute('data-phase', 'slow');
  await expect(page.getByRole('status')).toHaveText(
    "Оплата ще обробляється. Предмет з'явиться сам, можна грати далі",
  );

  // The provider's confirmation lands late, server to server.
  const paid = await request.post(`${fakeUrl}/pay`, { maxRedirects: 0 });
  expect(paid.status()).toBe(303);
  await expect(async () => {
    await page.clock.fastForward(10_000);
    await expect(checkout).toHaveAttribute('data-phase', 'paid', { timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
  await expect(checkout).toContainText('Скін твій');
});

test('@shop a refund takes the skin back: it is for sale again', async ({
  page,
  playwright,
  request,
}) => {
  const token = await accountToken(() => playwright.request.newContext(), request);
  const fakeUrl = await toFakeCheckout(page, token);
  await page.getByTestId('fake-pay').click();
  await page.waitForURL(/\/shop\/checkout\//);
  await expect(page.getByTestId('checkout')).toHaveAttribute('data-phase', 'paid', {
    timeout: 20_000,
  });
  await page.getByTestId('checkout-choose').click();
  await expect(testRow(page)).toContainText('Уже твоє');

  const refunded = await request.post(`${fakeUrl}/refund`, { maxRedirects: 0 });
  expect(refunded.status()).toBe(303);
  await page.goto('/');
  await page.getByTestId('open-skins').click();
  await expect(testRow(page).getByTestId('skin-buy')).toBeVisible();
  await expect(testRow(page)).not.toContainText('Уже твоє');
});
