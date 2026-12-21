/**
 * D209, D224 (issue 106 decision 6): personal ×2 timers. A player with «Я користуюсь скрінрідером» gets the mark
 * «Таймери ×2» as soon as the match starts; a player without it gets it when focus first comes into «План».
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('D209: the screen reader setting marks the seat from the start of the match', async ({
  browser,
}) => {
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem('rl.screenReader', '1'));
  const page = await context.newPage();
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await expect(page.locator('[data-testid="player"].you [data-testid="slow"]')).toHaveText(
    'Таймери ×2',
  );
  await expect(page.locator('[data-testid="player"] [data-testid="slow"]')).toHaveCount(1);
});

test('D209: focus coming into «План» marks the seat', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  await expect(page.getByTestId('player').first()).toBeVisible();
  await expect(page.getByTestId('slow')).toHaveCount(0);
  await page.getByTestId('plan').getByRole('button').first().focus();
  await expect(page.locator('[data-testid="player"].you [data-testid="slow"]')).toHaveText(
    'Таймери ×2',
  );
});
