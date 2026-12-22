/**
 * Re-audit r5 u5 L3: the results' contrast tests read the text, which still makes 4.5:1 over a 75 % dim while the
 * match's HUD shows through it (round 3 u1 M1, u5 M2). This one reads the dim itself: every colour of the layer's
 * background is at least 90 % opaque.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

const MIN_ALPHA = 0.9;

test('390×844: the results dim is dense enough that the match does not show through', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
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
    const { color, image } = await results.evaluate((e) => {
      const s = getComputedStyle(e);
      return { color: s.backgroundColor, image: s.backgroundImage };
    });
    // The colours of the gradient as the browser resolved them (color-mix gives rgba / color(srgb … / a)).
    const alphas = [...image.matchAll(/(?:rgba?|color)\(([^()]*)\)/g)].map((m) => {
      const body = m[1] ?? '';
      const slash = body.split('/')[1];
      if (slash !== undefined) return Number(slash.trim());
      const parts = body.split(',');
      return parts.length === 4 ? Number(parts[3]) : 1;
    });
    expect(alphas.length, image).toBeGreaterThan(0);
    expect(Math.min(...alphas), image).toBeGreaterThanOrEqual(MIN_ALPHA);
    // No fill of its own beside the gradient (a cream one was round 2's H2).
    expect(color).toBe('rgba(0, 0, 0, 0)');
  } finally {
    await context.close();
  }
});
