/**
 * Issue 103 decision 7 (WCAG 1.4.13): on desktop the mouse over a cell shows its name; the tip stays while the
 * pointer is over it, Esc hides it, and leaving the board hides it.
 */
import { expect, test } from '@playwright/test';
import { cameraAtRest } from './camera.ts';
import { openPlay } from './hub.ts';

test('a mouse over a cell shows its name; Esc and leaving the board hide it', async ({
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
  // A still board on the own turn: while motion plays the board shows no tips.
  await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', {
    timeout: 20_000,
  });
  await cameraAtRest(page);

  const cellOnPage = (cell: number): Promise<{ x: number; y: number }> =>
    page
      .evaluate((c) => {
        const hooks = (
          window as unknown as {
            __rollisleBoard?: { cellOnPage: (c: number) => { x: number; y: number } | null };
          }
        ).__rollisleBoard;
        return hooks?.cellOnPage(c) ?? null;
      }, cell)
      .then((p) => {
        if (p === null) throw new Error(`no cell ${cell} on the page`);
        return p;
      });
  const at = await cellOnPage(9);
  await page.mouse.move(at.x, at.y);
  const tip = page.getByTestId('board-tip');
  await expect(tip).toBeVisible();
  await expect(tip).toHaveAttribute('role', 'tooltip');
  expect(((await tip.textContent()) ?? '').length).toBeGreaterThan(1);

  // Hoverable: the pointer can move onto the tip without losing it.
  const box = await tip.boundingBox();
  if (box === null) throw new Error('no tip box');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(tip).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);

  await page.mouse.move(at.x, at.y);
  await page.mouse.move(5, 5);
  await expect(tip).toHaveCount(0);

  // With a picked cell, Esc over another cell only hides the tip; the next Esc closes the card.
  await page.mouse.click(at.x, at.y);
  const card = page.getByTestId('cell-card');
  await expect(card).toBeVisible();
  const other = await cellOnPage(14);
  await page.mouse.move(other.x, other.y);
  await expect(tip).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await context.close();
});
