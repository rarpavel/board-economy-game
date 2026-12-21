/**
 * Re-audit u5 M5: the kit v2 groups (forms, hud, icon, nav, overlay) get visual baselines too, on a phone and on a
 * desktop width, so a change to a shared component shows up before a screen does.
 */
import { expect, test } from '@playwright/test';

const GROUPS = ['forms', 'hud', 'icon', 'nav', 'overlay'] as const;

for (const width of [360, 1280] as const) {
  test(`UI kit v2 at ${width} px: every group matches its baseline`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 800 } });
    try {
      const page = await context.newPage();
      await page.goto('/ui-kit.html');
      await expect(page.getByTestId('ui-kit')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      for (const group of GROUPS) {
        await expect(page.getByTestId(`kit-${group}`)).toHaveScreenshot(
          `kit-${group}-${width}.png`,
          { maxDiffPixelRatio: 0.002, animations: 'disabled', caret: 'hide' },
        );
      }
    } finally {
      await context.close();
    }
  });
}
