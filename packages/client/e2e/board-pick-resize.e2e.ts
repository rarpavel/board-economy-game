/**
 * Island plan I-G3 across a new board size: a picked cell's camera move goes with the cell when the board is laid out
 * again (a card that comes or goes, or the phone's size, can resize the board's slot). Closing the card then takes the
 * camera back to the whole board; it used to stay zoomed in (board-pick 360×640 on a loaded CI).
 */
import { expect, test, type Page } from '@playwright/test';
import { cameraAtRest } from './camera.ts';
import { openPlay } from './hub.ts';

type Point = { x: number; y: number };

function hook<T>(page: Page, call: string): Promise<T> {
  return page.evaluate(
    (c) =>
      new Function('h', `return h.${c}`)(
        (window as unknown as { __rollisleBoard: unknown }).__rollisleBoard,
      ) as T,
    call,
  );
}

test('phone: after the board is resized, closing a picked cell’s card zooms back out', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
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
  const at = await hook<Point>(page, 'cellOnPage(9)');
  await page.mouse.click(at.x, at.y);
  const card = page.getByTestId('cell-card');
  await expect(card).toBeVisible();
  // Cell 9 or a neighbour on a busy machine: the test is about the camera, not the hit test.
  const picked = await hook<number | null>(page, 'selectedCell()');
  expect(picked).not.toBeNull();
  await expect.poll(() => hook<number>(page, 'zoom()')).toBeGreaterThan(1);

  // A new size lays the board out again while the cell is picked.
  await page.setViewportSize({ width: 360, height: 600 });
  await expect.poll(() => hook<number>(page, 'zoom()')).toBeGreaterThan(1);
  expect(await hook(page, 'selectedCell()')).toBe(picked);

  await card.locator('..').getByRole('button', { name: 'Закрити' }).click();
  await expect(card).toHaveCount(0);
  await expect.poll(() => hook<number>(page, 'zoom()')).toBe(1);
  await context.close();
});
