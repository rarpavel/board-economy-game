/**
 * #92 part a: the design-system components at 360 px: visual baselines per block (threshold 0.2%) and touch targets ≥44×44
 * on every button (UX v2 §2).
 */
import { expect, test } from '@playwright/test';

const BLOCKS = ['buttons', 'players', 'cards', 'buy', 'banners', 'sheet'] as const;

test('UI kit: every variant matches its baseline, every button ≥44×44', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  try {
    const page = await context.newPage();
    await page.goto('/ui-kit.html');
    await expect(page.getByTestId('ui-kit')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    for (const block of BLOCKS) {
      await expect(page.getByTestId(`kit-${block}`)).toHaveScreenshot(`kit-${block}.png`, {
        maxDiffPixelRatio: 0.002,
        animations: 'disabled',
      });
    }
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('button')]
        .map((b) => ({
          name: b.getAttribute('aria-label') ?? b.textContent ?? '',
          r: b.getBoundingClientRect(),
        }))
        .filter(({ r }) => r.width < 44 || r.height < 44)
        .map(({ name, r }) => `${name}: ${Math.round(r.width)}×${Math.round(r.height)}`),
    );
    expect(small).toEqual([]);
  } finally {
    await context.close();
  }
});
