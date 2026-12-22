/**
 * Re-audit r4 u5 M1: the kit's overlay block is four buttons; this opens each overlay (Modal, Confirm, Sheet, Toast)
 * and compares the window with its baseline on a phone and a desktop width, so a broken scrim, panel or toast fails
 * the pull request instead of a screen.
 */
import { expect, test, type Page } from '@playwright/test';

const SHOT = { maxDiffPixelRatio: 0.002, animations: 'disabled', caret: 'hide' } as const;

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

for (const width of [360, 1280] as const) {
  test(`UI kit overlays at ${width} px: each opened overlay matches its baseline`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width, height: 800 } });
    try {
      const page = await context.newPage();
      await page.goto('/ui-kit.html');
      await expect(page.getByTestId('ui-kit')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const block = page.getByTestId('kit-overlay');
      // The overlays cover the window, not the block: the block is scrolled to the top so each starts from the same view.
      await block.evaluate((el) => el.scrollIntoView({ block: 'start' }));

      await page.getByTestId('kit-open-modal').click();
      await expect(page.getByTestId('kit-modal')).toBeVisible();
      await settle(page);
      await expect(page).toHaveScreenshot(`overlay-modal-${width}.png`, SHOT);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('kit-modal')).toBeHidden();

      await page.getByTestId('kit-open-confirm').click();
      await expect(page.getByTestId('kit-confirm')).toBeVisible();
      await settle(page);
      await expect(page).toHaveScreenshot(`overlay-confirm-${width}.png`, SHOT);
      await page.getByTestId('kit-confirm-cancel').click();
      await expect(page.getByTestId('kit-confirm')).toBeHidden();

      await page.getByTestId('kit-open-sheet').click();
      await expect(page.getByTestId('kit-sheet-overlay')).toBeVisible();
      await settle(page);
      await expect(page).toHaveScreenshot(`overlay-sheet-${width}.png`, SHOT);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('kit-sheet-overlay')).toBeHidden();

      await page.getByTestId('kit-push-toast').click();
      const toast = page.getByTestId('kit-toasts').locator('.rl-toastx').first();
      await expect(toast).toBeVisible();
      // A toast under the pointer is held (Toast.tsx), so it outlives the screenshot's retries.
      await toast.hover();
      await settle(page);
      await expect(page).toHaveScreenshot(`overlay-toast-${width}.png`, SHOT);
    } finally {
      await context.close();
    }
  });
}
