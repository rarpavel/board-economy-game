/**
 * #92 visual baselines of in-match states at 360×640 and 360×560 (threshold 0.2%). The scripted server (every roll
 * 1 + 2, host first) makes the states repeatable: the turn's bar before the roll, the buy card on cell 3, and the
 * auction card after declining. Whole page, with the parts that change on their own hidden: the board canvas
 * (software WebGL), the clock, timer rings and the avatars' «Запас».
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

const OPTIONS = { maxDiffPixelRatio: 0.002, animations: 'disabled' } as const;

/** Hidden for the whole test (a mask would paint over the cards that sit on the board). */
const STYLE = 'canvas, [data-testid="clock"], .timer, .zapas { visibility: hidden !important; }';

for (const height of [640, 560]) {
  test(`360×${height}: roll, buy and auction match their baselines`, async ({ browser }) => {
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
      await page.addStyleTag({ content: STYLE });
      const match = page.getByTestId('match');

      const roll = page.getByRole('button', { name: 'Кинути', exact: true });
      await expect(roll).toBeVisible({ timeout: 20_000 });
      await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
      // «Твій хід» (G2) can come after the board rests since round 2 C1: let it go before the picture.
      await expect(page.getByTestId('turn-banner')).toHaveCount(0, SETTLED);
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`roll-${height}.png`, OPTIONS);

      await roll.click();
      await expect(page.getByRole('button', { name: /^Купити за / })).toBeVisible(SETTLED);
      await expect(page.getByTestId('turn-banner')).toHaveCount(0, SETTLED);
      await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
      await expect(page).toHaveScreenshot(`buy-${height}.png`, OPTIONS);

      await page.getByRole('button', { name: 'Не купувати' }).click();
      await expect(
        page.getByTestId('auction').getByRole('heading', { name: 'Аукціон' }),
      ).toBeVisible();
      // A bot bids 2 s after the auction opens (D133): a loaded runner gets here before or after it. The baseline is the
      // state after that opening bid, which then waits for the host.
      await expect(page.getByTestId('auction-high')).toHaveText(/^Ставка 35, /, SETTLED);
      await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
      await expect(page).toHaveScreenshot(`auction-${height}.png`, OPTIONS);
    } finally {
      await context.close();
    }
  });
}
