/**
 * #92 part b, UI redesign M1: the match sheet on a phone held upright. The board keeps the screen: the sheet starts
 * closed whatever the height, the dock's «Майно» opens it over the island above the dock, and its ✕ or a second tap of
 * «Майно» closes it. (Before M1 it was a 44 pt row under the board, open from 700 px high.)
 */
import { expect, test, type Browser } from '@playwright/test';

async function match(browser: Browser, height: number) {
  const context = await browser.newContext({ viewport: { width: 360, height } });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  return { context, page };
}

for (const height of [560, 760]) {
  test(`360×${height}: closed at first, the dock's «Майно» opens it, ✕ closes it`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const { context, page } = await match(browser, height);
    try {
      const slot = page.getByTestId('dock-property');
      await expect(slot).toHaveAttribute('aria-pressed', 'false');
      const box = await slot.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      await expect(page.getByRole('combobox', { name: 'Анімації' })).toBeHidden();
      await slot.click();
      await expect(slot).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('combobox', { name: 'Анімації' })).toBeVisible();
      await expect(page.getByRole('combobox', { name: 'Анімації' })).toBeInViewport();
      await page.getByTestId('match-sheet').getByRole('button', { name: 'Закрити' }).click();
      await expect(slot).toHaveAttribute('aria-pressed', 'false');
      await expect(page.getByRole('combobox', { name: 'Анімації' })).toBeHidden();
      // The page never scrolls: the frame is the screen.
      const scroll = await page.evaluate(
        () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
      );
      expect(scroll).toBeLessThanOrEqual(0);
    } finally {
      await context.close();
    }
  });
}

test('640×360 (phone held sideways, no frame yet): the sheet keeps its 44 pt row', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 640, height: 360 } });
  const page = await context.newPage();
  try {
    await page.goto('/');
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click();
    const handle = page.getByRole('button', { name: /Майно і налаштування$/ });
    await expect(handle).toHaveAttribute('aria-expanded', 'false');
    expect((await handle.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await handle.click();
    await expect(handle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('dock-property')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
