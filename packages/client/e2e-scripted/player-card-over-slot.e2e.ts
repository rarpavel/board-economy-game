/**
 * Scenario audit r1 group 4 H5: on a 360×640 phone the lower buttons of an open player card lay under the card slot,
 * so «Поскаржитися» and the block confirm could not be tapped once a decision card showed. With the buy card up, every
 * button of an open player card is the element a tap reaches.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

test('360×640: an open player card is above the buy card, its buttons take the tap', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    hasTouch: true,
  });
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
    await expect(page.getByTestId('buy-card')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);

    const other = page.getByTestId('players').getByTestId('player').nth(1);
    await other.locator('.avatar-menu').click();
    const card = other.getByTestId('player-more');
    await expect(card).toBeVisible();
    const buttons = card.locator('button');
    expect(await buttons.count()).toBeGreaterThan(0);
    const blocked = await card.evaluate((el) =>
      [...el.querySelectorAll('button')]
        .filter((b) => {
          const r = b.getBoundingClientRect();
          const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return at === null || !b.contains(at);
        })
        .map((b) => b.textContent),
    );
    expect(blocked).toEqual([]);
  } finally {
    await context.close();
  }
});
