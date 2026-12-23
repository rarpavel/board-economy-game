/**
 * Round 2 (u2 M8): on a short screen «Реванш» and «На хаб» are on the first screen of the results, without a scroll:
 * the moment is smaller, the actions stay at the sheet's foot, and held sideways the sheet stands beside the moment.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

for (const viewport of [
  { width: 360, height: 640 },
  { width: 844, height: 390 },
  { width: 1024, height: 640 },
]) {
  test(`${viewport.width}×${viewport.height}: the results' actions are on the first screen`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport });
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
      await expect(page.getByTestId('results')).toBeVisible({ timeout: 20_000 });
      // The win sequence ends within 3.5 s; the sheet is then where it stays.
      await page.waitForTimeout(3_600);

      for (const button of [
        page.getByTestId('rematch'),
        page.getByRole('button', { name: 'На головну' }),
      ]) {
        const box = await button.boundingBox();
        if (box === null) throw new Error('no button');
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
        // Nothing lies over it: a tap at its centre reaches it.
        const onTop = await button.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return at !== null && el.contains(at);
        });
        expect(onTop).toBe(true);
      }
    } finally {
      await context.close();
    }
  });
}
