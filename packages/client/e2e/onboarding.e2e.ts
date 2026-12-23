/**
 * #94: first launch goes language → age → nick → hub; under 13 only an anonymous counter reaches the server (issue 100)
 * and the app opens on «Гра для 13+» until the 24-hour mark passes.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';

/** A device that has never opened the game (the config's storage state marks onboarding done). */
async function freshDevice(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 360, height: 640 },
  });
  return { page: await context.newPage(), close: () => context.close() };
}

test('13+: language, age, nick, then the hub; the guest is made after the age step', async ({
  browser,
}) => {
  const { page, close } = await freshDevice(browser);
  try {
    const api: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/api/')) api.push(r.url());
    });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Мова гри' })).toBeVisible();
    await page.getByRole('button', { name: 'Українська' }).click();
    await expect(page.getByRole('heading', { name: 'Місяць і рік народження' })).toBeVisible();
    expect(api).toEqual([]);
    await page.getByTestId('birth-month').selectOption('3');
    await page.getByTestId('birth-year').selectOption('2000');
    await page.getByRole('button', { name: 'Далі' }).click();
    await expect(page.getByRole('heading', { name: 'Як тебе звати в грі?' })).toBeVisible();
    await expect(page.getByTestId('nick')).toHaveText(/^[\p{L}]+ \d{4}$/u);
    expect(api.some((u) => u.includes('/api/auth/sign-in/anonymous'))).toBe(true);
    await page.getByRole('button', { name: 'Далі' }).click();
    await expect(page.getByTestId('hub-play').or(page.locator('.hub-side'))).toBeVisible();

    await page.reload();
    await expect(page.getByTestId('hub-play').or(page.locator('.hub-side'))).toBeVisible();
  } finally {
    await close();
  }
});

test('under 13: the neutral screen, only the anonymous counter, no token, only the retry mark', async ({
  browser,
}) => {
  const { page, close } = await freshDevice(browser);
  try {
    let api = 0;
    // Issue 100 decision 4 (D244): one anonymous day counter, with the platform only, is the single request.
    const counters: { url: string; body: unknown; auth: string | undefined }[] = [];
    page.on('request', (r) => {
      if (r.url().endsWith('/api/counters/age-gate-blocked')) {
        counters.push({ url: r.url(), body: r.postDataJSON(), auth: r.headers()['authorization'] });
        return;
      }
      if (r.url().includes('/api/') || r.url().includes(':2577')) api += 1;
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Українська' }).click();
    const year = String(new Date().getFullYear() - 5);
    await page.getByTestId('birth-month').selectOption('1');
    await page.getByTestId('birth-year').selectOption(year);
    await page.getByRole('button', { name: 'Далі' }).click();
    // Safety audit r1 H4 (D320): no threshold and no retry date on screen; a line for parents.
    await expect(page.getByTestId('age-blocked')).toContainText('Зараз ця гра тобі не підходить');
    await expect(page.getByTestId('age-blocked')).not.toContainText('13');
    await expect(page.getByTestId('age-parents')).toContainText('admin@ralevio.com');
    await expect.poll(() => counters.length).toBe(1);
    expect(counters[0]?.body).toEqual({ platform: 'web' });
    expect(counters[0]?.auth).toBeUndefined();

    const stored = await page.evaluate(() => Object.keys(localStorage).sort());
    expect(stored).toEqual(['rl.ageRetryAfter', 'rl.locale']);
    await page.reload();
    await expect(page.getByTestId('age-blocked')).toBeVisible();

    // After 24 hours the steps start again.
    await page.evaluate(() => localStorage.setItem('rl.ageRetryAfter', String(Date.now() - 1)));
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Мова гри' })).toBeVisible();
    expect(api).toBe(0);
    expect(counters).toHaveLength(1);
  } finally {
    await close();
  }
});

test('«Нагадаємо» after 14 days without a match, once; skip goes to the hub', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await page.evaluate(() =>
      localStorage.setItem('rl.lastMatchAt', String(Date.now() - 15 * 24 * 60 * 60 * 1000)),
    );
    await page.reload();
    await expect(page.getByTestId('remind')).toContainText('Час і мета');
    await expect(page.getByTestId('remind')).toContainText('40 хв');
    await page.getByRole('button', { name: 'Далі' }).click();
    await expect(page.getByTestId('remind')).toContainText('Групи й рівні');
    await page.getByRole('button', { name: 'Пропустити' }).click();
    await expect(page.getByTestId('hub-play').or(page.locator('.hub-side'))).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('hub-play').or(page.locator('.hub-side'))).toBeVisible();
    await expect(page.getByTestId('remind')).toHaveCount(0);

    // 13 days: no cards.
    await page.evaluate(() => {
      localStorage.removeItem('rl.remindedAt');
      localStorage.setItem('rl.lastMatchAt', String(Date.now() - 13 * 24 * 60 * 60 * 1000));
    });
    await page.reload();
    await expect(page.getByTestId('hub-play').or(page.locator('.hub-side'))).toBeVisible();
    await expect(page.getByTestId('remind')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
