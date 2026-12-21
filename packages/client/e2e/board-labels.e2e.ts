/**
 * Island plan I-L2: «Ціни / Назви / Чисто» next to the desktop camera buttons, one choice at a time, kept on the
 * device across a reload.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('the labels toggle sits by the camera buttons and keeps its choice', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();

  const group = page.getByRole('radiogroup', { name: 'Підписи на полі' });
  await expect(group).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('zoom-controls').getByTestId('label-density')).toBeVisible();
  const prices = group.getByRole('radio', { name: 'Ціни' });
  const names = group.getByRole('radio', { name: 'Назви' });
  await expect(prices).toBeChecked();
  await group.getByText('Назви').click();
  await expect(names).toBeChecked();
  await expect(prices).not.toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('rl.boardLabels'))).toBe('names');
  if (process.env['SHOT_DIR']) {
    await group.getByText('Ціни').click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${process.env['SHOT_DIR']}/desktop-prices.png` });
  }
  await context.close();
});
