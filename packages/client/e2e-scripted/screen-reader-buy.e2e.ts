/**
 * Scenario audit r2 group 7 M-5: a screen reader hears the player's own purchase, not only the journal.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

test('the own purchase is spoken politely with the journal line', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click({ timeout: 20_000 });
  const match = page.getByTestId('match');
  const roll = page.getByRole('button', { name: 'Кинути', exact: true });
  await expect(roll).toBeVisible({ timeout: 20_000 });
  await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
  await roll.click();
  const buy = page.getByRole('button', { name: /^Купити за / });
  await expect(buy).toBeVisible(SETTLED);
  await buy.click();
  await expect(page.getByTestId('say-polite')).toHaveText(/^Купівля → .+: .+, \d/, SETTLED);
});
