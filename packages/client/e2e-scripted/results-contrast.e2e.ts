/**
 * Round 2 audits u3 H2, u5 H1: on a phone the results keep their espresso dim, so the light heading («4-те місце»)
 * and the gap line read. The frame used to paint the layer cream, 1.17:1 for the white heading.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

for (const [width, height] of [
  [390, 844],
  [844, 390],
] as const) {
  test(`${width}×${height}: the results heading is light on a dark dim`, async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: { width, height } });
    try {
      const page = await context.newPage();
      await page.goto('/');
      await openPlay(page);
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await page.getByRole('button', { name: 'Старт' }).click();
      await page.locator('.role-card').first().click({ timeout: 20_000 });
      await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await page.getByTestId('menu-open').click();
      await page
        .getByTestId('match-menu')
        .getByRole('button', { name: 'Здатися', exact: true })
        .click();
      await page.getByTestId('match-confirm-confirm').click();
      const results = page.getByTestId('results');
      await expect(results).toBeVisible({ timeout: 20_000 });
      const style = await results.evaluate((e) => {
        const s = getComputedStyle(e);
        return { color: s.backgroundColor, image: s.backgroundImage };
      });
      // No solid cream fill over the dim: the layer's own espresso gradient shows.
      expect(style.image).toContain('gradient');
      expect(style.color).toBe('rgba(0, 0, 0, 0)');
    } finally {
      await context.close();
    }
  });
}
