/**
 * Issue 103 decisions 2–3: on desktop (≥1024 × 640) the decision cards live in the right panel and never cover the
 * board canvas; no horizontal scroll.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

async function box(l: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const b = await l.boundingBox();
  if (b === null) throw new Error('no box');
  return b;
}

function intersects(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

async function noHorizontalScroll(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
}

for (const [width, height] of [
  [1024, 640],
  [1440, 900],
] as const) {
  test(`${width}×${height}: role pick and the turn's card sit beside the board`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();

    await expect(page.locator('main.screen.match.desktop')).toBeVisible();
    const canvas = page.locator('.board-wrap canvas');
    await expect(canvas).toBeVisible({ timeout: 20_000 });
    const rolePick = page.getByTestId('role-pick');
    await expect(rolePick).toBeVisible();
    expect(intersects(await box(rolePick), await box(canvas))).toBe(false);
    await noHorizontalScroll(page);
    await page.screenshot({ path: test.info().outputPath(`role-pick-${width}.png`) });

    await page.locator('.role-card').first().click();
    const roll = page.getByRole('button', { name: /^Кинути/ });
    await expect(roll).toBeVisible({ timeout: 60_000 });
    const bar = page.locator('.action-bar');
    expect(intersects(await box(bar), await box(canvas))).toBe(false);
    expect((await box(canvas)).width).toBeGreaterThan(300);
    await noHorizontalScroll(page);
    await page.screenshot({ path: test.info().outputPath(`turn-${width}.png`) });
    expect(errors).toEqual([]);
    await context.close();
  });
}
