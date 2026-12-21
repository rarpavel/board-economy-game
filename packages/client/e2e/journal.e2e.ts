/** Spec §14, UX v2 §8 row 11: the sheet's «Журнал» tab lists the match events as text, newest first. */
import { expect, test } from '@playwright/test';

test('the journal tab shows «Твій хід» and the own roll; «Моє майно» comes back', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 360, height: 760 } });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();

  const roll = page.getByRole('button', { name: 'Кинути', exact: true });
  await expect(roll).toBeVisible({ timeout: 60_000 });
  // UI redesign M1: the dock's «Журнал» opens the sheet on its journal tab.
  await page.getByTestId('dock-journal').click();
  await expect(page.getByRole('tab', { name: 'Журнал' })).toHaveAttribute('aria-selected', 'true');
  const journal = page.getByTestId('journal');
  await expect(journal.locator('li').first()).toHaveText(/^Твій хід/);
  await expect(page.getByRole('combobox', { name: 'Анімації' })).toBeHidden();

  // The own roll: «1: a і b, клітинка: …» goes on top.
  await roll.click();
  await expect(journal.locator('li').filter({ hasText: /^\d: \d і \d, клітинка: / })).toHaveCount(
    1,
    { timeout: 15_000 },
  );

  await page.getByRole('tab', { name: 'Моє майно' }).click();
  await expect(journal).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Анімації' })).toBeVisible();
  await context.close();
});
