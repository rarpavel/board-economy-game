/**
 * #96 decision 7 (D64): «Як грати» opens the 20 glossary terms from Settings and from the match menu; a disclosure
 * button with aria-expanded, then a definition list, so it works from the keyboard.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('«Як грати» in Settings: 20 terms, from the keyboard', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await page.getByTestId('open-settings').click();
    const howTo = page.getByRole('button', { name: 'Як грати' });
    await expect(howTo).toHaveAttribute('aria-expanded', 'false');
    await howTo.focus();
    await page.keyboard.press('Enter');
    await expect(howTo).toHaveAttribute('aria-expanded', 'true');
    const list = page.locator('dl.glossary');
    await expect(list.locator('dt')).toHaveCount(20);
    await expect(list.locator('dt').first()).toHaveText("Об'єкт");
    // Placeholders are filled: no {…} left in any definition.
    expect(await list.locator('dd').allTextContents()).not.toContainEqual(
      expect.stringMatching(/[{}]/),
    );
  } finally {
    await context.close();
  }
});

test('«Як грати» in the match menu', async ({ browser }) => {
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
    await page.locator('.role-card').first().click();
    const handle = page.getByRole('button', { name: 'Майно і налаштування' });
    if ((await handle.getAttribute('aria-expanded')) === 'false') await handle.click();
    await page.getByRole('button', { name: 'Як грати' }).click();
    await expect(page.locator('dl.glossary dt')).toHaveCount(20);
    await expect(page.locator('dl.glossary dd').nth(18)).toContainText('40');
  } finally {
    await context.close();
  }
});
