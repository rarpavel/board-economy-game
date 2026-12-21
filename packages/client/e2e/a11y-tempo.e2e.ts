/**
 * D209, D224 (issue 106 decision 6): personal ×2 timers. A player with «Я користуюсь скрінрідером» gets the mark
 * «Таймери ×2» as soon as the match starts. Island plan I-A3 (О10, D224 changed): focus in «План» no longer asks for
 * them (a sighted keyboard player would get them unnoticed); turning the setting on in the match does.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';
import { openMenu } from './matchMenu.ts';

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

test('I-A3: «План» from the keyboard opens a card; only the setting in the match marks the seat', async ({
  browser,
}) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  await expect(page.getByTestId('player').first()).toBeVisible();
  const cell = page.getByTestId('plan-field').getByRole('button').nth(1);
  await cell.focus();
  await expect(page.getByTestId('plan')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('cell-card')).toBeVisible();
  await expect(page.locator('.cell-card')).toBeFocused();
  await expect(page.getByTestId('slow')).toHaveCount(0);
  // M4b: the setting lives in the match menu «☰» on desktop too. The switch input is visually hidden; the whole row is
  // its label.
  await page.keyboard.press('Escape');
  await openMenu(page);
  await page.getByTestId('match-menu').getByTestId('screen-reader-setting').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-testid="player"].you [data-testid="slow"]')).toHaveText(
    'Таймери ×2',
  );
});
