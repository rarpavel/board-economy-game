/** issue 106 decision 4: «Твій хід» goes to the assertive region and the roll with its move to the polite one. */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('live regions speak the own turn and the move after a roll', async ({ browser }) => {
  test.setTimeout(150_000);
  const context = await browser.newContext({ locale: 'uk-UA' });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click({ timeout: 15_000 });

    const roll = page.getByRole('button', { name: 'Кинути', exact: true });
    await expect(roll).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('say-assertive')).toContainText('Твій хід', { timeout: 10_000 });
    await roll.click();
    await expect(page.getByTestId('say-polite')).toContainText(/: \d і \d, клітинка: /, {
      timeout: 15_000,
    });
  } finally {
    await context.close();
  }
});
