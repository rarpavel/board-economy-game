/**
 * Plan screen «Аукціон» on a phone held upright: the bids are the dock's hero row (the opening bid across, the raises
 * «+step = total» under it), «Пас» stays in the card, on the left also for «Для лівої руки».
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

for (const leftHand of [false, true]) {
  test(`360×640${leftHand ? ' left-handed' : ''}: bids in the dock, «Пас» in the card`, async ({
    browser,
  }) => {
    test.setTimeout(60_000);
    const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
    if (leftHand) await context.addInitScript(() => localStorage.setItem('rl.leftHand', '1'));
    try {
      const page = await context.newPage();
      await page.goto('/');
      await openPlay(page);
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await page.getByRole('button', { name: 'Старт' }).click();
      await page.locator('.role-card').first().click({ timeout: 20_000 });
      await page.getByRole('button', { name: 'Кинути', exact: true }).click({ timeout: 20_000 });
      await page.getByRole('button', { name: 'На аукціон' }).click();

      const dock = page.locator('.match-dock');
      const card = page.getByTestId('auction');
      await expect(card.getByRole('heading', { name: 'Аукціон' })).toBeVisible();
      const start = dock.getByRole('button', { name: /^Почати з / });
      await expect(start).toBeInViewport();
      await expect(dock.getByRole('button', { name: /^Підняти ставку до / }).first()).toBeVisible();
      await expect(card.getByRole('button', { name: /^Почати з / })).toHaveCount(0);

      const passButton = card.getByRole('button', { name: 'Пас' });
      await expect(passButton).toBeVisible();
      const pass = await passButton.boundingBox();
      // The dock's hero row, whatever its first bid says by now: the bot may already have opened the auction, and
      // then «Почати з …» is gone (CI «no boxes»).
      const startBox = await dock.locator('.auction-bids.docked > button').first().boundingBox();
      if (pass === null || startBox === null) throw new Error('no boxes');
      expect(pass.x).toBeLessThan(40);
      // The card stays above the dock's hero row.
      expect(pass.y + pass.height).toBeLessThanOrEqual(startBox.y);
    } finally {
      await context.close();
    }
  });
}
