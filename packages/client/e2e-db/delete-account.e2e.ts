/**
 * Issue 109 (spec 109-accounts, client e2e): an account deletes itself from Profile («Видалити акаунт», the checkbox,
 * «Видалити назавжди»), sees «Акаунт буде видалено {date}» seven days ahead, and the device starts over. Signed in
 * again within the 7 days, the hub shows the deletion banner; «Скасувати видалення» clears it on the server.
 * Better Auth allows 3 `/sign-in/*` calls per 10 s from one address: this test makes one and shop.e2e.ts one, so the
 * folder passes in one run, not with `--repeat-each`.
 */
import { expect, test, type APIRequestContext } from '@playwright/test';
import { DB_SERVER_PORT } from '../playwright.db.config.ts';

const API = `http://127.0.0.1:${DB_SERVER_PORT}`;
const DAY = 24 * 60 * 60 * 1000;

test('an account schedules its deletion from Profile and cancels it after signing in again', async ({
  browser,
  playwright,
  request,
}) => {
  test.setTimeout(90_000);
  const fresh = async <T>(use: (r: APIRequestContext) => Promise<T>): Promise<T> => {
    // Each sign-in from its own request context: a session cookie kept from the last one would be reused.
    const own = await playwright.request.newContext();
    try {
      return await use(own);
    } finally {
      await own.dispose();
    }
  };
  const codeOf = async (email: string, not = ''): Promise<string> => {
    let code = '';
    await expect(async () => {
      const r = await request.get(`${API}/dev/last-email-code?email=${encodeURIComponent(email)}`);
      expect(r.ok()).toBe(true);
      code = ((await r.json()) as { code: string }).code;
      expect(code).not.toBe(not);
    }).toPass({ timeout: 10_000 });
    return code;
  };

  // An account made the way the client makes one: a guest links the address.
  const email = `e2e-delete-${Date.now()}@example.com`;
  const token = await fresh(async (r) => {
    const res = await r.post(`${API}/api/auth/sign-in/anonymous`);
    expect(res.ok()).toBe(true);
    return ((await res.json()) as { token: string }).token;
  });
  const auth = { Authorization: `Bearer ${token}` };
  expect(
    (await request.post(`${API}/api/account/link-email`, { headers: auth, data: { email } })).ok(),
  ).toBe(true);
  const linkCode = await codeOf(email);
  const linked = await request.post(`${API}/api/account/link-email/verify`, {
    headers: auth,
    data: { email, otp: linkCode },
  });
  expect(await linked.json()).toEqual({ result: 'linked' });

  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await page.evaluate((t) => localStorage.setItem('rollisle.session', t), token);
    await page.reload();

    await page.getByTestId('open-profile').click();
    await expect(page.getByTestId('account-linked')).toBeVisible();
    await page.getByTestId('account-delete').click();
    const forever = page.getByTestId('delete-forever');
    await expect(forever).toBeDisabled();
    await page.getByTestId('delete-agree').check();
    const before = Date.now();
    await forever.click();
    const scheduled = page.getByTestId('delete-scheduled');
    await expect(scheduled).toContainText('Акаунт буде видалено');
    const date = (at: number): string =>
      new Intl.DateTimeFormat('uk-UA', { dateStyle: 'long' }).format(new Date(at));
    // Seven days ahead; the minute of the call may fall on either side of midnight.
    expect([date(before + 7 * DAY), date(Date.now() + 7 * DAY)]).toContain(
      (await scheduled.getByRole('status').textContent())?.replace('Акаунт буде видалено ', ''),
    );

    // The device starts over from the first-launch steps.
    await page.getByTestId('delete-ok').click();
    await expect(
      page.getByRole('heading', { name: /^(Мова гри|Місяць і рік народження)$/ }),
    ).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('rollisle.session'))).toBeNull();

    // Signing in again within the 7 days: the hub shows the banner with «Скасувати видалення».
    const again = await fresh(async (r) => {
      const sent = await r.post(`${API}/api/auth/email-otp/send-verification-otp`, {
        data: { email, type: 'sign-in' },
      });
      expect(sent.ok()).toBe(true);
      const res = await r.post(`${API}/api/auth/sign-in/email-otp`, {
        data: { email, otp: await codeOf(email, linkCode) },
      });
      expect(res.ok()).toBe(true);
      return ((await res.json()) as { token: string }).token;
    });
    await page.evaluate((t) => {
      localStorage.setItem('rollisle.session', t);
      localStorage.setItem('rl.onboarded', '1');
    }, again);
    await page.reload();
    const banner = page.getByTestId('deletion-banner');
    await expect(banner).toContainText('Акаунт буде видалено');
    await banner.getByTestId('deletion-cancel').click();
    await expect(banner).toBeHidden();

    const session = await request.get(`${API}/api/auth/get-session`, {
      headers: { Authorization: `Bearer ${again}` },
    });
    const user = ((await session.json()) as { user: { deletionAt?: string | null } }).user;
    expect(user.deletionAt ?? null).toBeNull();
  } finally {
    await context.close();
  }
});
