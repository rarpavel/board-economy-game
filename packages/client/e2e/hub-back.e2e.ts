/**
 * Menus clarity audit r1 M11: the system «back» (browser button, phone gesture) on a hub screen returns to «Грати»
 * instead of closing the game; on-screen «back» reuses the same history entry, so screens do not pile up.
 */
import { expect, test } from '@playwright/test';

test('system back from a hub screen returns to «Грати»', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  try {
    await page.goto('/');
    await expect(page.getByTestId('hub-play')).toBeVisible();
    await page.locator('.hub-tabbar').getByRole('button', { name: 'Профіль' }).click();
    await expect(page.getByTestId('hub-play')).toHaveCount(0);
    await page.goBack();
    await expect(page.getByTestId('hub-play')).toBeVisible();

    // Opened and closed on screen, then opened again: still one entry, and back returns to «Грати» again.
    await page.getByTestId('open-settings').click();
    await expect(page.getByTestId('settings')).toBeVisible();
    await page.getByRole('button', { name: 'Назад' }).first().click();
    await expect(page.getByTestId('hub-play')).toBeVisible();
    await page.getByTestId('open-settings').click();
    await expect(page.getByTestId('settings')).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('hub-play')).toBeVisible();
    await expect(page).toHaveURL(/127\.0\.0\.1/);
  } finally {
    await context.close();
  }
});
