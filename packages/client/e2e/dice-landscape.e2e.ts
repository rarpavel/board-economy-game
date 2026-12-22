/**
 * Re-audit r2 u4 H4: on a phone held sideways the island is small on screen, and the dice with their sum came out
 * bigger than it and lay over the players' rail (84 CSS px per die at 844×390). They follow the island's size on the
 * page now, and never go under the readable floor (MIN_DIE_CSS_PX). A phone held upright and a desktop keep their dice.
 */
import { expect, test, type Page } from '@playwright/test';
import { MIN_DIE_CSS_PX } from '../src/board/sizes.ts';
import { openPlay } from './hub.ts';

interface Hooks {
  readonly diceCss: () => number;
}

async function diceCss(page: Page): Promise<number> {
  return page.evaluate(() => {
    const h = (window as unknown as { __rollisleBoard?: Hooks }).__rollisleBoard;
    return h === undefined ? 0 : h.diceCss();
  });
}

for (const { width, height, min, max, touch } of [
  { width: 844, height: 390, min: MIN_DIE_CSS_PX, max: 45, touch: true },
  { width: 640, height: 360, min: MIN_DIE_CSS_PX, max: 40, touch: true },
  { width: 390, height: 844, min: 38, max: 40, touch: true },
  // Re-audit r5 island-1 M2: up to 1100 px wide the island takes the tablet columns (168 / 320) and grows a fifth.
  { width: 1024, height: 640, min: 47, max: 49, touch: false },
  { width: 1280, height: 800, min: 60, max: 63, touch: false },
]) {
  test(`${width}×${height}: a die is ${min}–${max} CSS px`, async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: touch,
      hasTouch: touch,
    });
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click();
    await expect(page.locator('[data-testid="board-slot"] canvas')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', {
      timeout: 30_000,
    });
    await expect.poll(() => diceCss(page), { timeout: 10_000 }).toBeGreaterThanOrEqual(min);
    expect(await diceCss(page)).toBeLessThanOrEqual(max);
    await context.close();
  });
}
