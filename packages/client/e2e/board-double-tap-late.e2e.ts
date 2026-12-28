/**
 * Nightly 24–28.12 (issue 341): on a busy phone the second tap of a double tap is handled after the camera has already
 * come to the picked cell. It still zooms in under the finger; it used to take the board back to the whole island.
 */
import { expect, test, type Page } from '@playwright/test';
import { cameraAtRest } from './camera.ts';
import { doubleTap } from './doubleTap.ts';
import { openPlay } from './hub.ts';

type Point = { x: number; y: number };

function cell(page: Page, i: number): Promise<Point> {
  return page.evaluate(
    (n) =>
      (
        window as unknown as { __rollisleBoard: { cellOnPage: (k: number) => Point } }
      ).__rollisleBoard.cellOnPage(n),
    i,
  );
}

/** Page distance between two far cells: grows with the zoom. */
async function spread(page: Page): Promise<number> {
  const [a, b] = [await cell(page, 0), await cell(page, 16)];
  return Math.hypot(a.x - b.x, a.y - b.y);
}

test('phone: a double tap the page handles late still zooms in under the finger', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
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
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', {
    timeout: 20_000,
  });
  await page.evaluate(() => scrollTo(0, 0));
  await cameraAtRest(page);
  const whole = await spread(page);
  const c = await cell(page, 9);

  await doubleTap(page, await context.newCDPSession(page), c, 800);

  await cameraAtRest(page);
  expect(await spread(page)).toBeGreaterThan(whole * 1.4);
  const after = await cell(page, 9);
  expect(Math.hypot(after.x - c.x, after.y - c.y)).toBeLessThan(4);
});
