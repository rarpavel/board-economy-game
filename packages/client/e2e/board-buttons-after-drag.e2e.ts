/**
 * Re-audit r3 island 2 H1: after a drag or a pinch of the island, «+», «−» and «Центрувати» work at once, without a
 * tap on the board first (the drag's click-swallow must only take the click that ends the drag).
 */
import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

type Point = { x: number; y: number };

const cell = (page: Page, i: number): Promise<Point> =>
  page.evaluate(
    (n) =>
      (
        window as unknown as { __rollisleBoard: { cellOnPage(n: number): Point } }
      ).__rollisleBoard.cellOnPage(n),
    i,
  );

async function spread(page: Page): Promise<number> {
  const [a, b] = [await cell(page, 0), await cell(page, 16)];
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function touch(
  cdp: CDPSession,
  type: 'touchStart' | 'touchMove' | 'touchEnd',
  points: readonly Point[],
): Promise<unknown> {
  return cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map((p, id) => ({ x: p.x, y: p.y, id })),
  });
}

test('phone: «−» and «Центрувати» answer the first tap after a drag of the island', async ({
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
  const cdp = await context.newCDPSession(page);
  const whole = await spread(page);
  const buttons = page.getByTestId('zoom-buttons');

  await buttons.locator('[data-key=zoomIn]').tap();
  await buttons.locator('[data-key=zoomIn]').tap();
  await expect.poll(() => spread(page)).toBeGreaterThan(whole * 1.4);
  const zoomed = await spread(page);

  // Drag the island with one finger.
  const box = await page.getByTestId('board-slot').boundingBox();
  if (box === null) throw new Error('no board slot');
  const from = { x: 195, y: box.y + box.height / 2 };
  const before = await cell(page, 4);
  await touch(cdp, 'touchStart', [from]);
  for (let k = 1; k <= 8; k++) await touch(cdp, 'touchMove', [{ x: from.x, y: from.y - k * 6 }]);
  await touch(cdp, 'touchEnd', []);
  expect((await cell(page, 4)).y - before.y).toBeLessThan(-20);

  // The very next tap on «−» zooms out.
  await buttons.locator('[data-key=zoomOut]').tap();
  await expect.poll(() => spread(page)).toBeLessThan(zoomed * 0.95);

  // And «Центрувати» brings the whole board back on its first tap.
  await touch(cdp, 'touchStart', [from]);
  for (let k = 1; k <= 8; k++) await touch(cdp, 'touchMove', [{ x: from.x - k * 6, y: from.y }]);
  await touch(cdp, 'touchEnd', []);
  await page.getByTestId('zoom-centre').tap();
  await expect.poll(() => spread(page)).toBeLessThan(whole * 1.05);
  await context.close();
});
