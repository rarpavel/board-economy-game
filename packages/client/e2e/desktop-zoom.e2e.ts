/**
 * Issue 103 decision 4: on desktop «+», «−» and «Центрувати» have visible labels, accessible names and 44 px
 * targets; «+» and the wheel zoom the board in, «Центрувати» shows the whole board again.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

/** Page distance between two far cells: grows with the zoom. */
async function spread(page: Page): Promise<number> {
  return page.evaluate(() => {
    const hooks = (
      window as unknown as {
        __rollisleBoard?: { cellOnPage: (c: number) => { x: number; y: number } | null };
      }
    ).__rollisleBoard;
    const a = hooks?.cellOnPage(0);
    const b = hooks?.cellOnPage(18);
    return a == null || b == null ? 0 : Math.hypot(a.x - b.x, a.y - b.y);
  });
}

test('zoom buttons and the wheel zoom the board; «Центрувати» shows it whole', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();

  const zoomIn = page.getByRole('button', { name: 'Наблизити' });
  const zoomOut = page.getByRole('button', { name: 'Віддалити' });
  const centre = page.getByRole('button', { name: 'Центрувати' });
  // Re-audit r3 u5 M5: the same plus and minus icons as the phone's camera buttons (board/ZoomControls ZoomSteps).
  await expect(zoomIn.locator('svg')).toBeVisible({ timeout: 20_000 });
  await expect(zoomOut.locator('svg')).toBeVisible();
  for (const b of [zoomIn, zoomOut, centre]) {
    const box = await b.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }

  // Own turn with a still board: bots' camera cues take the zoom over by design.
  await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', {
    timeout: 20_000,
  });
  await centre.click();
  await expect.poll(() => spread(page)).toBeGreaterThan(0);
  const whole = await spread(page);
  await zoomIn.click();
  await zoomIn.click();
  await expect.poll(() => spread(page)).toBeGreaterThan(whole * 1.4);

  await centre.click();
  await expect.poll(() => spread(page)).toBeLessThan(whole * 1.05);

  const canvas = page.locator('.board-wrap canvas');
  const box = await canvas.boundingBox();
  if (box === null) throw new Error('no canvas');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -200);
  await expect.poll(() => spread(page)).toBeGreaterThan(whole * 1.1);
  await context.close();
});
