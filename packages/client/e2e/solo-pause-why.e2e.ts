/**
 * Scenario audit r2 group 5 M5: «Продовжити?» says why it asks; during «Пауза в соло» it says the game is paused.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

async function setHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

for (const viewport of [
  { width: 360, height: 640 },
  { width: 1440, height: 900 },
]) {
  test(`${viewport.width}: the paused card says why`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByTestId('set-notimers').click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click();
    await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
      timeout: 60_000,
    });
    await setHidden(page, true);
    const why = page.getByTestId('still-there-why');
    await expect(why).toHaveText('Партія на паузі, поки тебе немає. Натисни, щоб грати далі');
    const box = await why.boundingBox();
    expect(box !== null && box.x >= 0 && box.x + box.width <= viewport.width).toBe(true);
    // On a phone it stands over the board, not over the HUD's players row.
    if (viewport.width < 768) {
      const card = await page.getByRole('alertdialog').boundingBox();
      const hud = await page.locator('.players').first().boundingBox();
      expect(card !== null && hud !== null && card.y >= hud.y + hud.height).toBe(true);
    }
    await page.screenshot({ path: `/tmp/still-${viewport.width}.png` });
    await setHidden(page, false);
    await expect(why).toHaveCount(0);
  });
}
