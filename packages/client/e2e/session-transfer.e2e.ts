/**
 * #94 decision 6 (D131): a guest moves to another browser with a one-use code from Settings; the new browser
 * claims it on the age step and lands in the hub as the same guest; the old browser starts over.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';

async function freshDevice(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 360, height: 640 },
  });
  return { page: await context.newPage(), close: () => context.close() };
}

async function onboard(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Українська' }).click();
  await page.getByTestId('birth-month').selectOption('3');
  await page.getByTestId('birth-year').selectOption('2000');
  await page.getByRole('button', { name: 'Далі' }).click();
  await expect(page.getByTestId('nick')).toBeVisible();
  await page.getByRole('button', { name: 'Далі' }).click();
  await expect(page.getByTestId('hub-play').or(page.locator('.hub-side'))).toBeVisible();
}

const token = (page: Page): Promise<string | null> =>
  page.evaluate(() => localStorage.getItem('rollisle.session'));

test('a code from Settings moves the guest to a new browser, once', async ({ browser }) => {
  const old = await freshDevice(browser);
  const fresh = await freshDevice(browser);
  try {
    await onboard(old.page);
    await old.page.getByTestId('open-settings').click();
    await old.page.getByRole('button', { name: 'Перейти на інший пристрій' }).click();
    const shown = await old.page.getByTestId('transfer-code').textContent();
    const code = /Код: ([A-Z0-9]{6})\./.exec(shown ?? '')?.[1];
    expect(code).toBeDefined();

    await fresh.page.goto('/');
    await fresh.page.getByRole('button', { name: 'Українська' }).click();
    await fresh.page.getByRole('button', { name: 'Переношу гру зі старого пристрою' }).click();
    await expect(
      fresh.page.getByRole('heading', { name: 'Код переносу зі старого пристрою' }),
    ).toBeVisible();
    // A code that cannot be one is refused on the device, without a request.
    await fresh.page.getByTestId('transfer-input').fill('ABC');
    await fresh.page.getByRole('button', { name: 'Перенести сюди' }).click();
    await expect(fresh.page.getByTestId('claim-error')).toHaveText(
      'Код не підходить або вже не діє. Код кімнати від друга вводять на головній: «Ввести код»',
    );
    await fresh.page.getByTestId('transfer-input').fill(` ${(code ?? '').toLowerCase()} `);
    await fresh.page.getByRole('button', { name: 'Перенести сюди' }).click();
    await expect(
      fresh.page.getByTestId('hub-play').or(fresh.page.locator('.hub-side')),
    ).toBeVisible();
    const before = await token(old.page);
    const moved = await token(fresh.page);
    expect(moved).not.toBeNull();
    expect(moved).not.toBe(before);
    await fresh.page.reload();
    await expect(
      fresh.page.getByTestId('hub-play').or(fresh.page.locator('.hub-side')),
    ).toBeVisible();

    // The old browser's session moved: asking again starts it over from the first-launch steps.
    await old.page.getByRole('button', { name: 'Перейти на інший пристрій' }).click();
    await expect(old.page.getByRole('heading', { name: 'Мова гри' })).toBeVisible();
    expect(await token(old.page)).toBeNull();

    // One use: a third browser cannot claim the same code.
    const third = await freshDevice(browser);
    try {
      await third.page.goto('/');
      await third.page.getByRole('button', { name: 'Українська' }).click();
      await third.page.getByRole('button', { name: 'Переношу гру зі старого пристрою' }).click();
      await third.page.getByTestId('transfer-input').fill(code ?? '');
      await third.page.getByRole('button', { name: 'Перенести сюди' }).click();
      await expect(third.page.getByTestId('claim-error')).toHaveText(
        'Код не підходить або вже не діє. Код кімнати від друга вводять на головній: «Ввести код»',
      );
    } finally {
      await third.close();
    }
  } finally {
    await old.close();
    await fresh.close();
  }
});
