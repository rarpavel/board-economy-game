/**
 * Scenario audit r1 group 7 H1: on a phone with «Розмір тексту» 200 % the buy card is taller than the room under the
 * HUD. It opens from its top, so the cell's name sits below the players' row, not under it, while «Купити за …»
 * stays in view (sticky at the bottom of the card's scroll box). Held sideways the column keeps its own height.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

for (const [width, height] of [
  [390, 844],
  [360, 640],
  [844, 390],
] as const) {
  test(`${width}×${height} at 200 %: the buy card shows its name and its button`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: true,
      isMobile: true,
    });
    await context.addInitScript(() => localStorage.setItem('rl.textScale', '200'));
    try {
      const page = await context.newPage();
      await page.goto('/');
      await openPlay(page);
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await page.getByRole('button', { name: 'Старт' }).click();
      await page.locator('.role-card').first().click({ timeout: 20_000 });
      const match = page.getByTestId('match');
      const roll = page.getByRole('button', { name: 'Кинути', exact: true });
      await expect(roll).toBeVisible({ timeout: 20_000 });
      await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
      await roll.click();
      const buy = page.getByRole('button', { name: /^Купити за / });
      await expect(buy).toBeVisible(SETTLED);
      await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
      await expect(buy).toBeInViewport({ ratio: 1 });
      // Held sideways the HUD is a column beside the card, not over it: the button is the check there.
      if (width > height) return;
      const heading = page.locator('.action-bar .buy-card h3').first();
      await expect(heading).toBeInViewport();
      const hud = await page.locator('.match-hud').boundingBox();
      const title = await heading.boundingBox();
      if (hud === null || title === null) throw new Error('no boxes');
      expect(title.y).toBeGreaterThanOrEqual(hud.y + hud.height - 1);
    } finally {
      await context.close();
    }
  });
}
