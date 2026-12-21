/**
 * Round 2 (u2 M5 / u4 M6): with no full group «Будувати» in the dock is grey and says why in a toast; it does not
 * open «Моє майно» with a grey button inside.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

test('390×844: «Будувати» without a full group says why and opens nothing', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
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
    const build = page.getByTestId('dock-build');
    await expect(build).toHaveAttribute('aria-disabled', 'true');
    // aria-disabled keeps the slot tappable (it says why); Playwright waits for «enabled», so the tap is forced.
    await build.click({ force: true });
    await expect(page.getByTestId('toast')).toHaveText('Збери повну групу, щоб будувати');
    await expect(page.getByTestId('dock-property')).not.toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('basket')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
