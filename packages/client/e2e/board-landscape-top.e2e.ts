/**
 * Re-audit r2 island 2 M6: on a phone held sideways a cell on the top row came to y = 80 under a 60 px HUD row, so a
 * token there stood under the chips. A card in the right column is beside the island and covers none of it, and a
 * resize no longer keeps a stale card inset: the picked cell comes into the free band.
 */
import { expect, test, type Page } from '@playwright/test';
import { cameraAtRest } from './camera.ts';
import { openPlay } from './hub.ts';

type Point = { x: number; y: number };

const hook = <T>(page: Page, call: string): Promise<T> =>
  page.evaluate(
    (c) =>
      new Function('h', `return h.${c}`)(
        (window as unknown as { __rollisleBoard: unknown }).__rollisleBoard,
      ) as T,
    call,
  );

test('844×390: a picked top-row cell comes below the HUD row', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 },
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
  await cameraAtRest(page);
  // The top-most cell of the island at the overview.
  const cells = await Promise.all(
    Array.from({ length: 32 }, (_, i) => hook<Point | null>(page, `cellOnPage(${i})`)),
  );
  let top = 0;
  cells.forEach((c, i) => {
    const best = cells[top];
    if (c !== null && (best === null || best === undefined || c.y < best.y)) top = i;
  });
  const at = cells[top];
  if (at === null || at === undefined) throw new Error('no cells');
  await page.touchscreen.tap(at.x, at.y);
  await expect.poll(() => hook<number | null>(page, 'selectedCell()')).toBe(top);
  await expect.poll(() => hook<number>(page, 'zoom()')).toBeGreaterThan(1.2);
  const hud = await page.locator('.match-hud').boundingBox();
  if (hud === null) throw new Error('no HUD');
  // A token stands about 40 px above its cell's point: the cell is at least that far below the HUD row.
  await expect
    .poll(async () => (await hook<Point>(page, `cellOnPage(${top})`)).y, { timeout: 10_000 })
    .toBeGreaterThan(hud.y + hud.height + 40);
  await context.close();
});
