/**
 * #90 item 4 (R3-L2): on a 360×640 phone the dice stay ≥ 32 px and the sum text ≥ 14 px. The dice are drawn on the
 * board canvas in its screen layer (never zoomed), so their size on the page is the canvas px size × the canvas scale.
 */
import { expect, test } from '@playwright/test';
import { DIE_PX, MIN_DIE_CSS_PX, MIN_SUM_CSS_PX, SUM_FONT_PX } from '../src/board/sizes.ts';
import { openPlay } from './hub.ts';

test('dice and sum readable at 360×640', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click();
    const canvas = page.locator('canvas').first();
    await expect(canvas).toBeVisible({ timeout: 30_000 });
    const scale = await canvas.evaluate(
      (c: HTMLCanvasElement) => c.getBoundingClientRect().width / c.width,
    );
    expect(DIE_PX * scale).toBeGreaterThanOrEqual(MIN_DIE_CSS_PX);
    expect(SUM_FONT_PX * scale).toBeGreaterThanOrEqual(MIN_SUM_CSS_PX);
  } finally {
    await context.close();
  }
});
