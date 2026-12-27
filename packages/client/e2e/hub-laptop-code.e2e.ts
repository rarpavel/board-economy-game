/**
 * Scenario audit r3 group 1 M-2: on a laptop window (1366×657, 1440×789) the code field of «З друзями» was below the
 * panel's edge. «Ввести код» under «Як граємо?» brings it into view with the cursor in it.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

const CASES = [
  { viewport: { width: 1366, height: 657 }, lang: 'Українська', next: 'Далі', code: 'Ввести код' },
  { viewport: { width: 1440, height: 789 }, lang: 'English', next: 'Next', code: 'Enter a code' },
] as const;

async function inView(page: Page, el: Locator): Promise<boolean> {
  const box = await el.boundingBox();
  const vh = page.viewportSize()?.height ?? 0;
  return box !== null && box.y >= 0 && box.y + box.height <= vh;
}

for (const c of CASES) {
  test(`«${c.code}» on a ${c.viewport.width}×${c.viewport.height} window`, async ({ browser }) => {
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      viewport: c.viewport,
    });
    try {
      const page = await context.newPage();
      await page.goto('/');
      await page.getByRole('button', { name: c.lang }).click();
      await page.getByTestId('birth-month').selectOption('3');
      await page.getByTestId('birth-year').selectOption('2000');
      await page.getByRole('button', { name: c.next }).click();
      await expect(page.getByTestId('nick')).toBeVisible();
      await page.getByRole('button', { name: c.next }).click();

      const jump = page.getByTestId('hub-side-code');
      await expect(jump).toHaveText(c.code);
      expect(await inView(page, jump)).toBe(true);
      const field = page.locator('.hub-side .hub-code input');
      await jump.click();
      await expect(field).toBeFocused();
      expect(await inView(page, field)).toBe(true);
      await page.keyboard.type('ABCD');
      await expect(field).toHaveValue('ABCD');
      await page.screenshot({ path: test.info().outputPath(`laptop-${c.viewport.width}.png`) });
    } finally {
      await context.close();
    }
  });
}
