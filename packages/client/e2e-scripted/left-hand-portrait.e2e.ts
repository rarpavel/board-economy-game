/**
 * Issue 107 decision 4 (M6): «Для лівої руки» mirrors the portrait turn: «Кинути» at the left edge with the timer
 * on its right, the buy card's main button on the left, and «Пас» on the left of the auction card (its bids are the
 * dock's hero row since S3 part 2, see auction-dock.e2e.ts).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

test('360×640 left-handed: roll, buy and «Пас» on the left', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  await context.addInitScript(() => localStorage.setItem('rl.leftHand', '1'));
  try {
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click({ timeout: 20_000 });
    await expect(page.locator('main.screen.match.phonePortrait.left-hand')).toBeVisible();
    const match = page.getByTestId('match');

    const roll = page.getByRole('button', { name: 'Кинути', exact: true });
    await expect(roll).toBeVisible({ timeout: 20_000 });
    await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
    const rollBox = await roll.boundingBox();
    const timer = await page.locator('.action-bar .timer').first().boundingBox();
    if (rollBox === null || timer === null) throw new Error('no boxes');
    expect(rollBox.x + rollBox.width).toBeLessThanOrEqual(timer.x);
    expect(rollBox.x).toBeLessThan(40);

    await roll.click();
    const buy = page.getByRole('button', { name: /^Купити за / });
    await expect(buy).toBeVisible(SETTLED);
    await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
    const buyBox = await buy.boundingBox();
    const toAuction = await page.getByRole('button', { name: 'Не купувати' }).boundingBox();
    if (buyBox === null || toAuction === null) throw new Error('no boxes');
    expect(buyBox.x + buyBox.width).toBeLessThanOrEqual(toAuction.x);

    await page.getByRole('button', { name: 'Не купувати' }).click();
    await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
    const pass = await page.getByRole('button', { name: 'Пас' }).boundingBox();
    if (pass === null) throw new Error('no box');
    expect(pass.x).toBeLessThan(40);
  } finally {
    await context.close();
  }
});
