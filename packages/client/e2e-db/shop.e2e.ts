/**
 * @shop issue 237 / 109: the whole web purchase against the stand-in server (Postgres, BILLING_FAKE=1,
 * DEV_EMAIL_CODES=1). A guest opens «Скіни», buys the test skin, is asked to link a login, links an email with the code
 * from `/dev/last-email-code`, pays on the fake provider's page and comes back to «Скін твій» → «Обрати зараз».
 */
import { expect, test } from '@playwright/test';
import { DB_SERVER_PORT } from '../playwright.db.config.ts';

const API = `http://127.0.0.1:${DB_SERVER_PORT}`;

test('@shop guest → link email → pay on the fake page → the skin is theirs', async ({
  browser,
  request,
}) => {
  // A fresh adult guest, as the age step would make it.
  const signIn = await request.post(`${API}/api/auth/sign-in/anonymous`);
  expect(signIn.ok()).toBe(true);
  const token = ((await signIn.json()) as { token: string }).token;
  const email = `e2e-${Date.now()}@example.com`;

  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  try {
    await context.addInitScript((t) => {
      // Every page load runs this: keep a token the app has replaced since (the merge).
      if (localStorage.getItem('rollisle.session') === null)
        localStorage.setItem('rollisle.session', t);
    }, token);
    const page = await context.newPage();
    await page.goto('/');
    await page.getByTestId('open-skins').click();
    const row = page.getByRole('listitem').filter({ hasText: 'skin.test' });
    await row.getByTestId('skin-buy').click();

    const card = page.getByTestId('buy-card');
    await expect(card).toContainText('skin.test');
    // No country from /geo on the dev server: the waiver is asked.
    await page.getByTestId('buy-waiver').check();
    await page.getByTestId('buy-pay').click();
    await expect(page.getByTestId('buy-needs-account')).toHaveText(
      'Покупки зберігаються в акаунті',
    );

    await page.getByTestId('link-email').fill(email);
    await page.getByTestId('link-send').click();
    await expect(page.getByTestId('link-code-step')).toBeVisible();
    let code = '';
    await expect(async () => {
      const r = await request.get(`${API}/dev/last-email-code?email=${encodeURIComponent(email)}`);
      expect(r.ok()).toBe(true);
      code = ((await r.json()) as { code: string }).code;
    }).toPass({ timeout: 10_000 });
    await page.getByTestId('link-code').fill(code);
    await page.getByTestId('link-confirm').click();
    await expect(page.getByTestId('buy-linked')).toHaveText("Вхід прив'язано");

    await expect(page.getByTestId('buy-waiver')).toBeChecked();
    await page.getByTestId('buy-pay').click();
    await page.waitForURL(/\/dev\/fake-checkout\//);
    await page.getByRole('button', { name: 'Pay' }).click();

    await page.waitForURL(/\/shop\/checkout\//);
    const checkout = page.getByTestId('checkout');
    await expect(checkout).toHaveAttribute('data-phase', 'paid', { timeout: 20_000 });
    await expect(checkout).toContainText('Скін твій');
    await page.getByTestId('checkout-choose').click();
    await expect(page.getByTestId('skins')).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'skin.test' })).toContainText(
      'Уже твоє',
    );
  } finally {
    await context.close();
  }
});

test('@shop a login that already has an account: «Продовжити» merges, then pays as the account', async ({
  browser,
  playwright,
  request,
}) => {
  // Each guest from its own request context: a session cookie kept from the last sign-in would be reused.
  const guest = async (): Promise<string> => {
    const own = await playwright.request.newContext();
    try {
      const r = await own.post(`${API}/api/auth/sign-in/anonymous`);
      expect(r.ok()).toBe(true);
      return ((await r.json()) as { token: string }).token;
    } finally {
      await own.dispose();
    }
  };
  const codeOf = async (email: string): Promise<string> => {
    let code = '';
    await expect(async () => {
      const r = await request.get(`${API}/dev/last-email-code?email=${encodeURIComponent(email)}`);
      expect(r.ok()).toBe(true);
      code = ((await r.json()) as { code: string }).code;
    }).toPass({ timeout: 10_000 });
    return code;
  };
  // An account made the way the client makes one: a guest links the address.
  const email = `e2e-acct-${Date.now()}@example.com`;
  const first = await guest();
  const auth = { Authorization: `Bearer ${first}` };
  expect(
    (await request.post(`${API}/api/account/link-email`, { headers: auth, data: { email } })).ok(),
  ).toBe(true);
  const linked = await request.post(`${API}/api/account/link-email/verify`, {
    headers: auth,
    data: { email, otp: await codeOf(email) },
  });
  expect(await linked.json()).toEqual({ result: 'linked' });

  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  try {
    await context.addInitScript(
      (t) => {
        // Every page load runs this: keep a token the app has replaced since (the merge).
        if (localStorage.getItem('rollisle.session') === null)
          localStorage.setItem('rollisle.session', t);
      },
      await guest(),
    );
    const page = await context.newPage();
    await page.goto('/');
    await page.getByTestId('open-skins').click();
    await page
      .getByRole('listitem')
      .filter({ hasText: 'skin.test' })
      .getByTestId('skin-buy')
      .click();
    await page.getByTestId('buy-waiver').check();
    await page.getByTestId('buy-pay').click();
    await page.getByTestId('link-email').fill(email);
    await page.getByTestId('link-send').click();
    await expect(page.getByTestId('link-code-step')).toBeVisible();
    // The sign-in code replaces the link code of the first step.
    await expect(async () => {
      expect(await codeOf(email)).not.toBe('');
    }).toPass();
    await page.getByTestId('link-code').fill(await codeOf(email));
    await page.getByTestId('link-confirm').click();
    await expect(page.getByTestId('link-exists')).toContainText('Цей вхід уже має акаунт');
    await page.getByTestId('link-continue').click();
    await expect(page.getByTestId('buy-linked')).toBeVisible();
    await page.getByTestId('buy-pay').click();
    await page.waitForURL(/\/dev\/fake-checkout\//);
    await page.getByRole('button', { name: 'Pay' }).click();
    await expect(page.getByTestId('checkout')).toHaveAttribute('data-phase', 'paid', {
      timeout: 20_000,
    });
  } finally {
    await context.close();
  }
});
