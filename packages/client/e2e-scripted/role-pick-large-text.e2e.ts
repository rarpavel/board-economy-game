/**
 * UI re-audit r9 M1 (spec §25 З400): with large text the role pick showed only its title and hints, and no role, on a
 * phone held sideways from 130 %, on low laptops at 200 % and with five players (one more hint line). The first role's
 * name has to be on the screen without scrolling: the pick has 20 s, and no pick is a random role for the whole match.
 * The room's riskiest case (640×360 at 150 %, five players) runs on every PR; the rest nightly (`@matrix`).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

const CASES = [
  { width: 640, height: 360, scale: 150, seats: 5, gate: true },
  { width: 640, height: 360, scale: 130, seats: 5, gate: false },
  { width: 640, height: 360, scale: 200, seats: 4, gate: false },
  { width: 640, height: 360, scale: 200, seats: 5, gate: false },
  { width: 1366, height: 650, scale: 150, seats: 5, gate: false },
  { width: 1366, height: 650, scale: 200, seats: 4, gate: false },
  { width: 1366, height: 650, scale: 200, seats: 5, gate: true },
  { width: 1024, height: 640, scale: 200, seats: 4, gate: false },
  { width: 1280, height: 720, scale: 200, seats: 5, gate: false },
  { width: 844, height: 390, scale: 200, seats: 5, gate: false },
  { width: 360, height: 640, scale: 200, seats: 5, gate: false },
] as const;

for (const { width, height, scale, seats, gate } of CASES) {
  const phone = width < 1024;
  test(`${width}×${height} at ${scale} %, ${seats} players: the role pick shows its title, timer and first role${gate ? '' : ' @matrix'}`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: phone,
      hasTouch: phone,
    });
    try {
      await context.addInitScript((v) => localStorage.setItem('rl.textScale', v), String(scale));
      const page = await context.newPage();
      await page.goto('/');
      await openPlay(page);
      for (let n = 4; n < seats; n++) await page.getByRole('button', { name: 'Місця +' }).click();
      for (let n = 4; n > seats; n--) await page.getByRole('button', { name: 'Місця −' }).click();
      await expect(page.getByTestId('seats')).toHaveText(String(seats));
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await page.getByRole('button', { name: 'Старт' }).click();
      const pick = page.getByTestId('role-pick');
      await expect(pick).toBeVisible({ timeout: 30_000 });
      // The skin's character lines come a moment later and grow the pick.
      await expect(pick.locator('.role-character').first()).toBeVisible();
      await page.waitForTimeout(1000);
      await expect(pick.locator('#role-pick-title')).toBeInViewport({ ratio: 1 });
      await expect(pick.getByRole('timer')).toBeInViewport({ ratio: 1 });
      await expect(pick.locator('.role-card').first().locator('.role-name')).toBeInViewport({
        ratio: 1,
      });
    } finally {
      await context.close();
    }
  });
}
