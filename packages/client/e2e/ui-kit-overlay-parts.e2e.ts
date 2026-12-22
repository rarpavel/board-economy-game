/**
 * Re-audit r5 u5 L2: ui-kit-overlays.e2e.ts compares the whole window at 0.2 % of its pixels, which a dimmer scrim,
 * square sheet corners, a round close button or a muted toast text stay under. This one shoots each overlay's own
 * panel (Modal, Confirm, Sheet, Toast) and a patch of bare scrim, with a tight colour tolerance, on a phone and a
 * desktop width. Same kit page, fonts and hinting as the other kit baselines (playwright.kit.config.ts).
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

/** A panel: up to 0.1 % of its pixels may differ, each by a small colour step only. */
const PANEL = {
  maxDiffPixelRatio: 0.001,
  threshold: 0.05,
  animations: 'disabled',
  caret: 'hide',
} as const;
/** The scrim over the kit's top-left corner: flat colour, no pixel may move. */
const SCRIM = { maxDiffPixels: 0, threshold: 0.02, animations: 'disabled' } as const;
const CORNER = { x: 0, y: 0, width: 48, height: 48 };

async function settle(page: Page): Promise<void> {
  // The kit's spinner loops for ever; only the finite animations (an overlay coming in) are waited for.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
}

async function shoot(page: Page, panel: Locator, name: string, scrim: boolean): Promise<void> {
  await expect(panel).toBeVisible();
  await settle(page);
  await expect(panel).toHaveScreenshot(`${name}.png`, PANEL);
  if (scrim) await expect(page).toHaveScreenshot(`${name}-scrim.png`, { ...SCRIM, clip: CORNER });
}

for (const width of [360, 1280] as const) {
  test(`UI kit overlay parts at ${width} px: panels, toast and scrim match their baselines`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width, height: 800 } });
    try {
      const page = await context.newPage();
      await page.goto('/ui-kit.html');
      await expect(page.getByTestId('ui-kit')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.getByTestId('kit-overlay').evaluate((el) => el.scrollIntoView({ block: 'start' }));

      await page.getByTestId('kit-open-modal').click();
      await shoot(page, page.getByTestId('kit-modal'), `part-modal-${width}`, true);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('kit-modal')).toBeHidden();

      await page.getByTestId('kit-open-confirm').click();
      await shoot(page, page.getByTestId('kit-confirm'), `part-confirm-${width}`, false);
      await page.getByTestId('kit-confirm-cancel').click();
      await expect(page.getByTestId('kit-confirm')).toBeHidden();

      await page.getByTestId('kit-open-sheet').click();
      await shoot(page, page.locator('.rl-sheetov'), `part-sheet-${width}`, true);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('kit-sheet-overlay')).toBeHidden();

      await page.getByTestId('kit-push-toast').click();
      const toast = page.getByTestId('kit-toasts').locator('.rl-toastx').first();
      // A toast under the pointer is held (Toast.tsx), so it outlives the screenshot's retries.
      await toast.hover();
      await shoot(page, toast, `part-toast-${width}`, false);
    } finally {
      await context.close();
    }
  });
}
