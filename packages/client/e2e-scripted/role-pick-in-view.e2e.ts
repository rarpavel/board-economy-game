/**
 * Scenario audit r5 group 7 M-3 (spec §25 З374): the role pick keeps «Обери роль», its timer and the first role on the
 * screen. Held sideways the bar scrolled to the pick's end a moment after it opened (the skin's character lines grew
 * it), even at 100 %; upright at 200 % the focus on the first role scrolled the title and the timer off a 360×640 phone.
 * The check waits past that moment.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

const CASES = [
  { width: 844, height: 390, scale: 100 },
  { width: 844, height: 390, scale: 200 },
  { width: 360, height: 640, scale: 200 },
] as const;

for (const { width, height, scale } of CASES) {
  test(`${width}×${height} at ${scale} %: the role pick shows its title, timer and first role`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: true,
      hasTouch: true,
    });
    try {
      await context.addInitScript((v) => localStorage.setItem('rl.textScale', v), String(scale));
      const page = await context.newPage();
      await page.goto('/');
      await openPlay(page);
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await page.getByRole('button', { name: 'Старт' }).click();
      const pick = page.getByTestId('role-pick');
      await expect(pick).toBeVisible({ timeout: 30_000 });
      // The skin's character lines come a moment later and grow the pick.
      await expect(pick.locator('.role-character').first()).toBeVisible();
      await page.waitForTimeout(1000);
      await expect(pick.locator('#role-pick-title')).toBeInViewport({ ratio: 1 });
      await expect(pick.getByRole('timer')).toBeInViewport({ ratio: 1 });
      await expect(pick.locator('.role-card').first()).toBeInViewport({ ratio: 0.3 });
    } finally {
      await context.close();
    }
  });
}
