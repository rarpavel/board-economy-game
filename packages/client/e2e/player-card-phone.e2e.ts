/**
 * Scenario audit r1 group 2 H4: on a phone the card of the 3rd or 4th player's chip ran 20–88 px past the left edge,
 * its nick and buttons cut off. Every chip's card now stays on the screen at 360 and 390 px wide.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

for (const viewport of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]) {
  test(`every player card stays on a ${viewport.width} px phone`, async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
    try {
      const page = await context.newPage();
      await page.goto('/');
      await openPlay(page);
      await page.getByTestId('solo-notimers').check();
      await page.getByRole('button', { name: 'Почати з ботами' }).click();
      await page.locator('.role-card').first().click({ timeout: 20_000 });
      const chips = page.getByTestId('players').getByTestId('player');
      await expect(chips).toHaveCount(4, { timeout: 20_000 });
      await expect(page.getByTestId('match')).toBeAttached();
      for (let i = 0; i < 4; i++) {
        const chip = chips.nth(i);
        await chip.locator('.avatar-menu').click();
        const card = chip.getByTestId('player-more');
        await expect(card).toBeVisible();
        const box = await card.boundingBox();
        expect(box, `card ${i + 1}`).not.toBeNull();
        if (box === null) continue;
        expect(box.x, `card ${i + 1} left`).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, `card ${i + 1} right`).toBeLessThanOrEqual(viewport.width);
        await page.keyboard.press('Escape');
        await expect(chip).not.toHaveAttribute('data-open', 'true');
      }
    } finally {
      await context.close();
    }
  });
}
