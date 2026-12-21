/**
 * Re-audit r2 i4 M2: a turn of the phone passes through a sharper names font for a moment (up to ×4, a 2048² atlas);
 * once the board is back, only the font its names use stays installed.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

const fonts = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    (
      window as unknown as { __rollisleBoard: { nameFonts: () => string[] } }
    ).__rollisleBoard.nameFonts(),
  );

test('phone turned sideways and back: one names font stays', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
  });
  const page = await context.newPage();
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect.poll(() => fonts(page)).toHaveLength(1);
  const start = await fonts(page);

  for (let i = 0; i < 2; i++) {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(600);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(600);
  }
  await expect.poll(() => fonts(page)).toEqual(start);
  await context.close();
});
