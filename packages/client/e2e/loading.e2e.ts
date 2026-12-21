/**
 * #92 decision 4 (C23): the loading block holds the board's place until the first frame, then gives way to the
 * canvas; it never covers the match controls.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('the loading block gives way to the board', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await expect(page.getByTestId('board-slot').locator('canvas')).toBeAttached({
      timeout: 20_000,
    });
    await expect(page.getByTestId('loading-board')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
