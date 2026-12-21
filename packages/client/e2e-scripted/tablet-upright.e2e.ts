/**
 * Round 2 (u4 M16): a tablet held upright is not a stretched phone: the players' chips are a tablet's size, the dock's
 * shade runs the screen's width (its controls keep the centred column).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

test('820×1180: tablet-size chips and a full-width dock shade', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 820, height: 1180 },
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
      timeout: 20_000,
    });
    const chip = await page.locator('.match-hud [data-testid="player"]').first().boundingBox();
    expect(chip?.height ?? 0).toBeGreaterThanOrEqual(80);
    const shade = await page
      .locator('.match-dock')
      .evaluate((el) => getComputedStyle(el).borderImageOutset);
    expect(shade).toBe('0 820px');
  } finally {
    await context.close();
  }
});
