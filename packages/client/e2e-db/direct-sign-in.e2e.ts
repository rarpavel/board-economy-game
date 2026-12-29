/**
 * З1030, the whole path on screen: a player with an account on a clean browser taps «Увійти» on each step that has it,
 * signs in with the email code and lands in the hub with no birth date asked. The age step comes after «Видалити
 * акаунт»: the player changed their mind, signs in on the same device and has «Скасувати видалення» (g6 F5).
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { DB_SERVER_PORT } from '../playwright.db.config.ts';

const API = `http://127.0.0.1:${DB_SERVER_PORT}`;
const CLEAN = {
  storageState: { cookies: [], origins: [] },
  viewport: { width: 390, height: 844 },
};

interface Account {
  readonly email: string;
  readonly id: string;
  /** The code sent last: the next one must differ. */
  code: string;
}

async function nextCode(request: APIRequestContext, account: Account): Promise<string> {
  const url = `${API}/dev/last-email-code?email=${encodeURIComponent(account.email)}`;
  await expect(async () => {
    const r = await request.get(url);
    expect(r.ok()).toBe(true);
    const { code } = (await r.json()) as { code: string };
    expect(code).not.toBe(account.code);
    account.code = code;
  }).toPass({ timeout: 10_000 });
  return account.code;
}

/** An account made the way the client makes one: a guest links the address. */
async function makeAccount(own: APIRequestContext, request: APIRequestContext): Promise<Account> {
  const guest = await own.post(`${API}/api/auth/sign-in/anonymous`);
  const { token, user } = (await guest.json()) as { token: string; user: { id: string } };
  await own.dispose();
  const headers = { Authorization: `Bearer ${token}` };
  const email = `e2e-direct-${user.id.toLowerCase()}@example.com`;
  const account: Account = { email, id: user.id, code: '' };
  const sent = await request.post(`${API}/api/account/link-email`, { headers, data: { email } });
  expect(sent.ok()).toBe(true);
  const linked = await request.post(`${API}/api/account/link-email/verify`, {
    headers,
    data: { email, otp: await nextCode(request, account) },
  });
  expect(await linked.json()).toEqual({ result: 'linked' });
  return account;
}

/** From the sign-in screen to the hub, as this very account. */
async function signIn(
  page: Page,
  request: APIRequestContext,
  account: Account,
  shot: string,
): Promise<void> {
  await expect(page.locator('#onb-sign-in')).toBeVisible();
  await expect(page.getByTestId('birth-year')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath(`sign-in-${shot}.png`) });
  await page.getByTestId('link-email').fill(account.email);
  await page.getByTestId('link-send').click();
  await page.getByTestId('link-code').fill(await nextCode(request, account));
  await page.getByTestId('link-confirm').click();
  await expect(page.getByTestId('open-profile')).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: test.info().outputPath(`hub-${shot}.png`) });
  const token = await page.evaluate(() => localStorage.getItem('rollisle.session'));
  const session = await request.get(`${API}/api/auth/get-session`, {
    headers: { Authorization: `Bearer ${token ?? ''}` },
  });
  expect(((await session.json()) as { user: { id: string } }).user.id).toBe(account.id);
}

test('from the language step, and from the age step after a deletion, which is then cancelled', async ({
  browser,
  playwright,
  request,
}) => {
  const account = await makeAccount(await playwright.request.newContext(), request);
  const context = await browser.newContext(CLEAN);
  try {
    const page = await context.newPage();
    let guests = 0;
    page.on('request', (r) => {
      if (r.url().endsWith('/sign-in/anonymous')) guests += 1;
    });
    await page.goto('/');
    await page.getByTestId('onb-sign-in-first').click();
    await signIn(page, request, account, 'language');
    await page.reload();
    await expect(page.getByTestId('open-profile')).toBeVisible();

    await page.getByTestId('open-profile').click();
    await page.getByTestId('account-delete').click();
    await page.getByTestId('delete-agree').check();
    await page.getByTestId('delete-forever').click();
    await page.getByTestId('delete-ok').click();
    await page.getByRole('button', { name: 'Українська' }).click();
    await page.getByTestId('onb-sign-in-age-step').click();
    await signIn(page, request, account, 'age');
    const banner = page.getByTestId('deletion-banner');
    await expect(banner).toContainText('Акаунт буде видалено');
    await banner.getByTestId('deletion-cancel').click();
    await expect(banner).toBeHidden();
    expect(guests).toBe(0);
  } finally {
    await context.close();
  }
});

test('from the nick step, where the age step has made a guest', async ({
  browser,
  playwright,
  request,
}) => {
  test.setTimeout(150_000);
  // Better Auth sends 3 codes a minute to one address of the network; the folder has used them by now.
  await new Promise((r) => setTimeout(r, 61_000));
  const account = await makeAccount(await playwright.request.newContext(), request);
  const context = await browser.newContext(CLEAN);
  try {
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: 'Українська' }).click();
    await page.getByTestId('birth-month').selectOption('3');
    await page.getByTestId('birth-year').selectOption('2000');
    await page.getByRole('button', { name: 'Далі' }).click();
    await page.getByTestId('onb-sign-in').click();
    await signIn(page, request, account, 'nick');
  } finally {
    await context.close();
  }
});
