/**
 * Re-audit r3 u5 M3 (F1): the contrast checks look at the screen, not at token pairs. The timer's seconds on the dock
 * (phone upright and sideways, the desktop panel's foot) and on the buy card's ribbon, and the results' heading,
 * kicker and gap line over their dim: each measured as drawn (contrast.ts), so a dark-on-dark ring like u5 M1 or a
 * HUD showing through the results like u5 M2 fails here.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { renderedContrast } from './contrast.ts';

/** WCAG 1.4.3 for normal text; the seconds and the kicker are small, the heading is large but held to the same. */
const AA = 4.5;

for (const viewport of [
  { width: 360, height: 640 },
  { width: 844, height: 390 },
  { width: 1440, height: 900 },
]) {
  test(`${viewport.width}×${viewport.height}: timer seconds and results text read as drawn`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ viewport, hasTouch: viewport.width < 1024 });
    try {
      const page = await context.newPage();
      await page.goto('/');
      await openPlay(page);
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await page.getByRole('button', { name: 'Старт' }).click();
      await page.locator('.role-card').first().click({ timeout: 20_000 });
      const roll = page.getByRole('button', { name: 'Кинути', exact: true });
      await expect(roll).toBeVisible({ timeout: 20_000 });

      const dockSec = page.getByTestId('timer').locator('.sec');
      await expect(dockSec).toBeVisible();
      expect(
        await renderedContrast(dockSec),
        'ring seconds beside «Кинути»',
      ).toBeGreaterThanOrEqual(AA);

      // Every roll is 1 + 2: the host lands on a free object and gets the buy card with the ring on its ribbon.
      await roll.click();
      const buy = page.getByRole('button', { name: /^Купити за/ });
      await expect(buy).toBeVisible({ timeout: 20_000 });
      const cardSec = page.locator(
        '.rl-card [data-testid=timer] .sec, .action-bar > [data-testid=timer] .sec',
      );
      await expect(cardSec.first()).toBeVisible();
      expect(
        await renderedContrast(cardSec.first()),
        'ring seconds on the buy card',
      ).toBeGreaterThanOrEqual(AA);

      await page.getByTestId('menu-open').click();
      await page
        .getByTestId('match-menu')
        .getByRole('button', { name: 'Здатися', exact: true })
        .click();
      await page.getByTestId('match-confirm-confirm').click();
      const results = page.getByTestId('results');
      await expect(results).toBeVisible({ timeout: 20_000 });
      await results.evaluate((el) =>
        Promise.all(
          el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined)),
        ),
      );
      // The kicker sits on its own honey pill (its box's corners are the dim, so the 10th percentile). The heading and
      // the gap line «До лідера бракувало» (the host gave up, so it is shown) sit on the dim itself: the worst pixel,
      // since a HUD chip under a 40 % dim covers too little of a box to move a percentile (re-audit r4 u5 M1).
      for (const [part, share] of [
        ['.results-kicker', 0.1],
        ['.results-heading', 0],
        ['.results-gap', 0],
      ] as const) {
        const el = results.locator(part);
        await expect(el).toBeVisible();
        expect(await renderedContrast(el, share), part).toBeGreaterThanOrEqual(AA);
      }
    } finally {
      await context.close();
    }
  });
}
