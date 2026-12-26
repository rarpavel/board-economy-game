/**
 * Scenario audit r2 group 4 L-1: after «Запрошення вже недійсне…» on the nick step the hub said nothing more. The hub
 * the onboarding leads to now repeats it (360×640 Ukrainian, 1440×900 English).
 */
import { expect, test } from '@playwright/test';

const CASES = [
  {
    viewport: { width: 360, height: 640 },
    locale: 'uk-UA',
    lang: 'Українська',
    next: 'Далі',
    gone: 'Запрошення вже недійсне: місце зайняте або партія пішла далі',
  },
  {
    viewport: { width: 1440, height: 900 },
    locale: 'en-US',
    lang: 'English',
    next: 'Next',
    gone: null,
  },
] as const;

for (const c of CASES) {
  test(`a gone «Покликати друга» link is named again on the hub (${c.viewport.width})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      viewport: c.viewport,
      locale: c.locale,
    });
    try {
      const page = await context.newPage();
      await page.route('**/api/invites/UsEd123456/preview', (route) =>
        route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' } }),
      );
      await page.goto('/c/UsEd123456');
      await page.getByRole('button', { name: c.lang }).click();
      await page.getByTestId('birth-month').selectOption('3');
      await page.getByTestId('birth-year').selectOption('2000');
      await page.getByRole('button', { name: c.next }).click();
      const onNick = page.getByTestId('invite-gone');
      await expect(onNick).toBeVisible();
      const text = c.gone ?? (await onNick.textContent()) ?? '';
      await page.getByTestId('nick-input').fill('Zoya');
      await page.getByRole('button', { name: c.next }).click();
      const notice = page.getByTestId('notice');
      await expect(notice).toHaveText(text);
      await page.screenshot({ path: test.info().outputPath(`hub-${c.viewport.width}.png`) });
    } finally {
      await context.close();
    }
  });
}
