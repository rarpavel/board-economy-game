import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

// Issue 105: on a phone the trade draft opens below the board. After «Обмін» it must come into view,
// without horizontal scroll, at the default text size and at 200 %.
for (const scale of ['100', '200']) {
  test(`trade draft comes into view on a 360×640 phone at ${scale} %`, async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
    await context.addInitScript((v) => localStorage.setItem('rl.textScale', v), scale);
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
      await page.getByRole('button', { name: 'Кинути', exact: true }).click({ timeout: 20_000 });
      await page.getByRole('button', { name: /^Купити за / }).click();
      // Round 2 C1: «Завершити хід» stays disabled until the board has played the purchase. On a slow runner the 2 s
      // auto-end (H16) can end the turn first and take the button away; the «Кинути» check below covers both.
      const end = page.getByRole('button', { name: 'Завершити хід' });
      await end.click(SETTLED).catch(async (e: unknown) => {
        if ((await end.count()) > 0) throw e;
      });
      await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
        timeout: 30_000,
      });
      await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);

      await page.getByRole('button', { name: 'Обмін', exact: true }).click();
      const draft = page.getByTestId('trade-draft');
      await expect(draft).toBeVisible();
      // Before the fix only the draft's top edge peeked in at the bottom of the screen.
      if (scale === '100') await expect(draft).toBeInViewport({ ratio: 0.5 });
      // At 200 % the draft is taller than the slot; its head and the «Даєш» side come into view. (Round-2 audit H7:
      // the title now names the recipient, «Обмін: Бот 2», one line more than «Обмін: 2», so half the card no longer
      // fits by a few px.)
      await expect(draft.getByRole('heading')).toBeInViewport();
      await expect(draft.getByRole('group', { name: 'Даєш' })).toBeInViewport({ ratio: 0.5 });
      const overflow = await page.evaluate(() => {
        const se = document.documentElement;
        return se.scrollWidth - se.clientWidth;
      });
      expect(overflow).toBe(0);
    } finally {
      await context.close();
    }
  });
}
