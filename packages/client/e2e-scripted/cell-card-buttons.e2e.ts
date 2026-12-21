/**
 * Round 2 audit i2 H1: the buttons in the picked cell's card take a finger or a mouse themselves. The card lets taps
 * through to the board around them, so a press on «Заставити» used to pick the cell under it and close the card.
 * Rolls are 1 + 2: the host lands on cell 3 and buys it, then mortgages it from the cell's card with a mouse press at
 * the button's centre.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

const cellOnPage = (page: Page, cell: number): Promise<{ x: number; y: number }> =>
  page.evaluate(
    (c) =>
      (
        window as unknown as {
          __rollisleBoard: { cellOnPage: (n: number) => { x: number; y: number } };
        }
      ).__rollisleBoard.cellOnPage(c),
    cell,
  );

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test(`${width}×${height}: «Заставити» in the cell card works from a pointer`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: { width, height } });
    try {
      const page = await context.newPage();
      await page.goto('/');
      await openPlay(page);
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await page.getByRole('button', { name: 'Старт' }).click();
      await page.locator('.role-card').first().click();
      await page.getByRole('button', { name: 'Кинути', exact: true }).click({ timeout: 20_000 });
      await page.getByRole('button', { name: /^Купити за/ }).click({ timeout: 20_000 });
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);

      const at = await cellOnPage(page, 3);
      await page.mouse.click(at.x, at.y);
      const card = page.getByTestId('cell-card');
      await expect(card).toBeVisible();
      const mortgage = card.getByRole('button', { name: /Заставити/ });
      await expect(mortgage).toBeVisible();
      // Wait for the camera that comes to the cell on a phone, then press the button where it is drawn.
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      await page.waitForTimeout(600);
      const box = await mortgage.boundingBox();
      expect(box).not.toBeNull();
      if (box === null) return;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      // The card stays, and the cell is now under a mortgage: its card offers the buy-back.
      await expect(card.getByRole('button', { name: /Викупити/ })).toBeVisible({ timeout: 10_000 });
    } finally {
      await context.close();
    }
  });
}
