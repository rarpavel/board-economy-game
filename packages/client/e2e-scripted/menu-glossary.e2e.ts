/**
 * Round 2 (u2 L2): on a phone «Як грати» in «☰» opens the terms in their own dialog; the menu stays short, so
 * «Здатися» and «Вийти» stay on the first screen, and closing the dialog comes back to the menu.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

test('360×640: the glossary is a dialog over the match menu', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click({ timeout: 20_000 });
    await page.getByTestId('menu-open').click();
    const menu = page.getByTestId('match-menu');
    await menu.getByRole('button', { name: 'Як грати' }).click();
    const dialog = page.getByTestId('glossary-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('dl.glossary dt')).toHaveCount(20);
    await page.screenshot({ path: test.info().outputPath('glossary.png') });

    await dialog.getByRole('button', { name: 'Закрити' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('dl.glossary')).toHaveCount(0);
    await expect(menu.getByRole('button', { name: 'Здатися', exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});
