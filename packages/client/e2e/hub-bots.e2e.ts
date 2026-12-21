/**
 * #93 decision 2: «Проти ботів» is listed first and starts a solo room at once (no waiting room step); the choice is
 * remembered on the device and marked «Останній вибір» on the next visit.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('«Проти ботів» starts a match with bots in one tap and is remembered', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    const options = page.locator('.play-option h2');
    await expect(options.first()).toContainText('Проти ботів');
    await page.getByRole('button', { name: 'Ботів −' }).click();
    await expect(page.getByTestId('bots')).toHaveText('2');
    await page.getByTestId('solo-notimers').check();
    await page.getByRole('button', { name: 'Почати з ботами' }).click();
    // Straight to the role pick: the host never sees the waiting room's «Старт».
    await expect(page.locator('.role-card').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('players').getByTestId('player')).toHaveCount(3);

    await page.goto('/');
    await page.evaluate(() => sessionStorage.clear());
    await page.goto('/');
    await openPlay(page);
    await expect(page.getByTestId('play-bots')).toContainText('Останній вибір');
  } finally {
    await context.close();
  }
});
