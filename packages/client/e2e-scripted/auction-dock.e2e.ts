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
    test.setTimeout(90_000);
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
      await page.getByRole('button', { name: 'Не купувати' }).click();

      const card = page.getByTestId('auction');
      await expect(card.getByRole('heading', { name: 'Аукціон' })).toBeVisible();
      await expect(card.getByRole('button', { name: /^Почати з / })).toHaveCount(0);

      // One read of both buttons: on a slow runner (after the round 2 C1 hold) the bots can bid and the auction can
      // close between two separate reads. The hero row's first bid is «Почати з …» until someone bids, then
      // «Підняти ставку до …».
      const boxes = await page.waitForFunction(
        () => {
          const name = (b: Element): string =>
            (b.getAttribute('aria-label') ?? b.textContent ?? '').trim();
          const rect = (b: Element | undefined): DOMRect | null =>
            b === undefined ? null : b.getBoundingClientRect();
          const bid = [...document.querySelectorAll('.match-dock button')].find((b) =>
            /^(Почати з|Підняти ставку до) /.test(name(b)),
          );
          const pass = [...document.querySelectorAll('[data-testid="auction"] button')].find(
            (b) => name(b) === 'Пас',
          );
          const s = rect(bid);
          const p = rect(pass);
          if (s === null || p === null || p.width === 0 || s.width === 0) return null;
          return { pass: { x: p.x, y: p.y, h: p.height }, start: { y: s.y, bottom: s.bottom } };
        },
        undefined,
        { timeout: 10_000 },
      );
      const { pass, start } = (await boxes.jsonValue()) as {
        pass: { x: number; y: number; h: number };
        start: { y: number; bottom: number };
      };
      // The bids are in view, «Пас» on the left of the card.
      expect(start.bottom).toBeLessThanOrEqual(640);
      expect(pass.x).toBeLessThan(40);
      // The card stays above the dock's hero row.
      expect(pass.y + pass.h).toBeLessThanOrEqual(start.y);
    } finally {
      await context.close();
    }
  });
}
