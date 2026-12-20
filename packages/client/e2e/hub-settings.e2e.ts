/**
 * #93 decision 1: Settings from the hub. The language switches the whole app at once and is remembered on the
 * device; sound and animation rows are there; Esc goes back to the hub (decision 6).
 */
import { expect, test } from '@playwright/test';

test('Settings: language switches at once and survives a reload, Esc goes back', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    locale: 'uk-UA',
  });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await page.getByTestId('open-settings').click();
    await expect(page.getByRole('heading', { name: 'Налаштування' })).toBeVisible();
    await expect(page.getByTestId('sound-settings')).toBeVisible();
    await expect(page.getByTestId('motion-settings')).toBeVisible();

    await page.getByRole('combobox', { name: 'Мова' }).click();
    await page.getByRole('option', { name: 'English' }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'How do we play?' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('heading', { name: 'How do we play?' })).toBeVisible();
    await page.getByTestId('open-settings').click();
    await page.getByRole('combobox', { name: 'Language' }).click();
    await page.getByRole('option', { name: 'Same as system' }).click();
    await page.getByRole('button', { name: 'Назад' }).click();
    await expect(page.getByRole('heading', { name: 'Як граємо?' })).toBeVisible();
  } finally {
    await context.close();
  }
});
