/**
 * Backlog A16 (UI re-audit r6 architect L7, spec §25 З420): on a 360×640 phone at 120–140 % the first auction's
 * explanation scrolled under «Пас» cut mid-line, with nothing to say there was more. While the card's middle can scroll
 * down, the foot casts an edge; at its end there is none, and none when the card fits.
 */
import { expect, test, type Locator } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

// An edge that is there: not «none», and not the transparent zero shadow the animation ends on.
const edge = (foot: Locator): Promise<boolean> =>
  foot.evaluate((f) => {
    const s = getComputedStyle(f).boxShadow;
    return s !== 'none' && !/0px 0px 0px 0px$/.test(s) && !/^rgba\(\d+, \d+, \d+, 0\)/.test(s);
  });

for (const scale of [130, 100]) {
  test(`360×640 at ${scale} %: the auction's foot shows an edge only while more text is under it`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
    try {
      await context.addInitScript((v) => localStorage.setItem('rl.textScale', v), String(scale));
      const page = await context.newPage();
      await page.goto('/');
      await openPlay(page);
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await page.getByRole('button', { name: 'Старт' }).click();
      await page.locator('.role-card').first().click(SETTLED);
      await page.getByRole('button', { name: 'Кинути', exact: true }).first().click(SETTLED);
      await page.getByRole('button', { name: 'Не купувати' }).click(SETTLED);
      const body = page.locator('.auction-card > .body');
      const foot = body.locator('> .foot');
      await expect(foot.getByRole('button', { name: 'Пас' })).toBeVisible(SETTLED);
      // The bots' opening bid (D133, ~2 s in) adds the high bid and a bidders' row and grows the card; measured before
      // it, the middle could still scroll by a few pixels when the poll below read a card that already fit.
      await expect(page.getByTestId('auction-high')).toHaveText(/^Ставка /, SETTLED);
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      const scrolls = await body.evaluate((b) => b.scrollHeight > b.clientHeight + 1);
      // At 130 % the middle always scrolls; at 100 % it fits once the bidders' row has settled.
      if (scale === 130) expect(scrolls, 'the middle scrolls').toBe(true);
      if (!scrolls) {
        await expect.poll(() => edge(foot)).toBe(false);
        return;
      }
      await expect.poll(() => edge(foot)).toBe(true);
      await body.evaluate((b) => b.scrollTo({ top: b.scrollHeight }));
      await expect.poll(() => edge(foot)).toBe(false);
    } finally {
      await context.close();
    }
  });
}
