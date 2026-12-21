/**
 * Issue 104 decision 2 (D30): «Для лівої руки» in Settings puts the landscape panel and the main button on the left.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('«Для лівої руки» puts the landscape panel and main button on the left', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByTestId('open-settings').click();
  const toggle = page.getByRole('switch', { name: 'Для лівої руки' });
  await expect(toggle).not.toBeChecked();
  // The switch input is visually hidden; the whole row is its label.
  await page.getByTestId('left-hand-setting').click();
  await expect(toggle).toBeChecked();
  await page.keyboard.press('Escape');

  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  const roll = page.getByRole('button', { name: /^Кинути/ });
  await expect(roll).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('main.screen.match.phoneLandscape.left-hand')).toBeVisible();

  // UI redesign M4a: the island fills the screen under the decision column; the board is the canvas beside it.
  const panel = await page.locator('.match-area--panel').boundingBox();
  const button = await roll.boundingBox();
  if (panel === null || button === null) throw new Error('no boxes');
  // The column is on the left, and the button sits in it, in the lower part of the screen.
  expect(panel.x).toBeLessThanOrEqual(1);
  expect(button.x + button.width).toBeLessThanOrEqual(panel.x + panel.width);
  expect(button.y + button.height).toBeGreaterThan(390 * 0.75);
  await context.close();
});
