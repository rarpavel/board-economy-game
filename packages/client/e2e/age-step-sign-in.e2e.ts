/**
 * Scenario audit r3 g6 L-1: the signed-out banner says «Увійди знову», and the age step offers it too: straight
 * to signing in, with no birth date (З1030), as from the language step.
 */
import { expect, test } from '@playwright/test';

const CASES = [
  {
    name: 'uk 360',
    viewport: { width: 360, height: 640 },
    lang: 'Українська',
    login: 'Вже маєш акаунт? Увійти',
  },
  {
    name: 'en 1440',
    viewport: { width: 1440, height: 900 },
    lang: 'English',
    login: 'Already have an account? Sign in',
  },
] as const;

for (const c of CASES) {
  test(`the age step leads to signing in (${c.name})`, async ({ browser }) => {
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      viewport: c.viewport,
    });
    try {
      const page = await context.newPage();
      await page.goto('/');
      await page.getByRole('button', { name: c.lang }).click();
      await page.getByTestId('birth-month').waitFor();
      await page.getByTestId('onb-sign-in-age-step').click();
      await expect(page.locator('#onb-sign-in')).toBeVisible();
      await expect(page.getByTestId('birth-year')).toHaveCount(0);
      await page.screenshot({ path: test.info().outputPath(`age-${c.viewport.width}.png`) });
    } finally {
      await context.close();
    }
  });
}
