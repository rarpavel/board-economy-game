/**
 * Round 2 Medium (line C): on a phone the doubles in a row no longer push the HUD a row down (u3 M4), and the dock's
 * timer ring says its seconds in light ink on the dock's dark gradient (u1 M11).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

/** WCAG relative luminance of an `rgb(r, g, b)` colour. */
function luminance(rgb: string): number {
  const [r, g, b] = (rgb.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map((v) => {
    const c = Number(v) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

for (const viewport of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]) {
  test(`${viewport.width}×${viewport.height}: doubles ride the clock, the ring reads on the dock`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport, hasTouch: true });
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

      // u1 M11: before the roll the ring stands on the dock's gradient (espresso), so its number is light.
      const sec = page.getByTestId('timer').locator('.sec');
      await expect(sec).toBeVisible();
      const color = await sec.evaluate((el) => getComputedStyle(el).color);
      expect(luminance(color)).toBeGreaterThan(0.8);

      // u3 M4: a doubles badge does not change the HUD's height. The badge comes with a double, which the dice decide,
      // so it is rendered the way ClockBar renders it in the frame.
      const hud = page.locator('.match-hud');
      const before = (await hud.boundingBox())?.height;
      await page.evaluate(() => {
        const clock = document.querySelector('[data-testid=clock]');
        const badge = document.createElement('p');
        badge.className = 'rl-badge num doubles-badge';
        badge.dataset.testid = 'doubles';
        badge.innerHTML =
          '<span aria-hidden="true">2</span><span class="visually-hidden">Дублів поспіль: 2</span>';
        clock?.after(badge);
      });
      await expect(page.getByTestId('doubles')).toBeVisible();
      expect((await hud.boundingBox())?.height).toBe(before);
      const place = await page.locator('.match-place').boundingBox();
      const clock = await page.getByTestId('clock').boundingBox();
      expect(place?.y).toBe(clock?.y);
    } finally {
      await context.close();
    }
  });
}
