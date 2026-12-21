/**
 * Re-audit r2 island 2 M2 and M7 on a phone held upright: a pinch that starts on the HUD does not zoom the page, and a
 * drag at the overview leaves the island where it is (it showed the whole board and was left 20 px off).
 */
import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

type Point = { x: number; y: number };

function cellOnPage(page: Page, i: number): Promise<Point> {
  return page.evaluate(
    (c) =>
      (
        window as unknown as { __rollisleBoard: { cellOnPage: (c: number) => Point } }
      ).__rollisleBoard.cellOnPage(c),
    i,
  );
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

test('phone: no page pinch on the frame, no drag at the overview', async ({ browser }) => {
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
  await expect(page.locator('.screen.match.frame')).toHaveCSS('touch-action', 'pan-x pan-y');
  const cdp = await context.newCDPSession(page);

  // A slow vertical drag over the island at the overview.
  const before = await cellOnPage(page, 9);
  const from = { x: 195, y: 420 };
  await touch(cdp, 'touchStart', [from]);
  for (let k = 1; k <= 8; k++) await touch(cdp, 'touchMove', [{ x: 195, y: 420 - k * 20 }]);
  await touch(cdp, 'touchEnd', []);
  await page.waitForTimeout(300);
  const after = await cellOnPage(page, 9);
  expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(2);

  // A pinch that starts on the HUD (top of the frame) leaves the page at its scale.
  const hud = page.locator('.match-hud');
  const box = await hud.boundingBox();
  if (box === null) throw new Error('no HUD');
  const y = box.y + box.height / 2;
  await touch(cdp, 'touchStart', [
    { x: 170, y },
    { x: 220, y },
  ]);
  for (let k = 1; k <= 8; k++) {
    await touch(cdp, 'touchMove', [
      { x: 170 - k * 15, y },
      { x: 220 + k * 15, y },
    ]);
  }
  await touch(cdp, 'touchEnd', []);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBeCloseTo(1, 2);
  await context.close();
});
