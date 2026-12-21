/**
 * #92 Z1: with a decision card open over the bottom of the board, the landing cell stays in the visible part above
 * it. The scripted server puts the host on cell 3 (a free property) on the first roll, so the buy card opens there.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

for (const height of [560, 640]) {
  test(`360×${height}: the landing cell stays above the buy card`, async ({ browser }) => {
    test.setTimeout(60_000);
    const context = await browser.newContext({ viewport: { width: 360, height } });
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
      const buy = page.getByRole('button', { name: /^Купити за / });
      await expect(buy).toBeVisible();
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);

      const seat = Number(await page.getByTestId('match').getAttribute('data-seat'));
      // The buy card spans the sticky bar; the camera works against its top edge (the bar's timer ring sits above).
      const card = await page.getByTestId('action-bar').locator('.rl-card').boundingBox();
      const canvas = await page.locator('canvas').first().boundingBox();
      const token = await page.evaluate(
        (s) =>
          (
            window as unknown as {
              __rollisleBoard: { tokenOnPage: (seat: number) => { x: number; y: number } | null };
            }
          ).__rollisleBoard.tokenOnPage(s),
        seat,
      );
      expect(card).not.toBeNull();
      expect(canvas).not.toBeNull();
      expect(token).not.toBeNull();
      if (card === null || canvas === null || token === null) return;
      expect(token.y).toBeGreaterThan(Math.max(canvas.y, 0));
      expect(token.y).toBeLessThan(card.y);
      expect(token.x).toBeGreaterThan(0);
      expect(token.x).toBeLessThan(360);
    } finally {
      await context.close();
    }
  });
}
