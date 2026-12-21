/**
 * Re-audit r2 island 2 L2: on desktop the cursor tells what the board does under it: a hand over a cell (a click picks
 * it), «grab» over a zoomed board away from cells, «grabbing» while the mouse drags it.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

type Point = { x: number; y: number };

const cell = (page: Page, i: number): Promise<Point> =>
  page.evaluate(
    (c) =>
      (
        window as unknown as { __rollisleBoard: { cellOnPage: (c: number) => Point } }
      ).__rollisleBoard.cellOnPage(c),
    i,
  );

const cursor = (page: Page): Promise<string> =>
  page.getByTestId('board-slot').evaluate((el) => (el as HTMLElement).style.cursor);

test('desktop: pointer over a cell, grab and grabbing on a zoomed board', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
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
  const c = await cell(page, 12);
  await page.mouse.move(c.x, c.y);
  await expect.poll(() => cursor(page)).toBe('pointer');

  // Zoomed in about the plaza's middle: the island's centre is no cell.
  const [a, b] = [await cell(page, 0), await cell(page, 16)];
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.wheel(0, -100);
  await page.mouse.wheel(0, -100);
  await page.mouse.move(mid.x + 1, mid.y + 1);
  await expect.poll(() => cursor(page)).toBe('grab');
  await page.mouse.down();
  await page.mouse.move(mid.x + 40, mid.y + 20, { steps: 6 });
  expect(await cursor(page)).toBe('grabbing');
  await page.mouse.up();
  expect(await cursor(page)).not.toBe('grabbing');
  await context.close();
});
