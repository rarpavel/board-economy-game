/**
 * Issue 103 decision 6: from 768 px «Налаштування» opens as a 480 px panel on the right over the hub; Esc closes it
 * and focus returns to the opener. A phone keeps the whole-screen page.
 */
import { expect, test } from '@playwright/test';

test('hub screens open as a right panel on desktop; Esc closes it and focus returns', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto('/');
  const opener = page.getByTestId('open-settings');
  await opener.click();
  const panel = page.getByRole('dialog', { name: 'Налаштування' });
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  expect(Math.round(box?.width ?? 0)).toBe(480);
  expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBe(1440);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(opener).toBeFocused();
  await context.close();
});

test('a phone keeps the hub screen as a whole page', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByTestId('open-settings').click();
  await expect(page.getByRole('heading', { name: 'Налаштування' })).toBeVisible();
  await expect(page.getByTestId('hub-panel')).toHaveCount(0);
  await expect(page.getByTestId('open-settings')).toHaveCount(0);
  await context.close();
});
