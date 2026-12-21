/**
 * Island plan I-R1: where the page sizes the canvas from its own backing size within a fixed cell (a short wide
 * window, tablet side grid), a narrower window and back gives the board its full size again.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

async function cssWidth(page: Page): Promise<number> {
  return page
    .locator('[data-testid="board-slot"] canvas')
    .evaluate((c: HTMLCanvasElement) => c.getBoundingClientRect().width);
}

test('a short wide window: narrower and back, the board grows back to its cell', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 600 } });
  const page = await context.newPage();
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  await expect(page.locator('[data-testid="board-slot"] canvas')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
  const full = await cssWidth(page);
  await page.setViewportSize({ width: 900, height: 600 });
  await expect.poll(() => cssWidth(page)).toBeLessThan(full - 20);
  await page.waitForTimeout(500);
  await page.setViewportSize({ width: 1280, height: 600 });
  await expect.poll(() => cssWidth(page), { timeout: 5_000 }).toBeGreaterThan(full - 2);
  await context.close();
});
