/**
 * Issue 105 / D207: the portrait budget at 360×560 and 360×640. The board stays ≥300 pt high in the turn, buy and
 * auction states, the avatar row is avatar and cash, and a tap on the own avatar shows the role and «Запас».
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

async function boardHeight(page: Page): Promise<number> {
  return page.evaluate(() => document.querySelector('canvas')?.getBoundingClientRect().height ?? 0);
}

for (const height of [560, 640]) {
  test(`360×${height}: board ≥300 pt, compact avatar row, «Запас» on tap`, async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: { width: 360, height } });
    try {
      const page = await context.newPage();
      await page.goto('/');
      await openPlay(page);
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await page.getByRole('button', { name: 'Старт' }).click();
      await page.locator('.role-card').first().click({ timeout: 20_000 });
      const match = page.getByTestId('match');
      await expect(page.locator('main.screen.match.phonePortrait')).toBeVisible();

      const roll = page.getByRole('button', { name: 'Кинути', exact: true });
      await expect(roll).toBeVisible({ timeout: 20_000 });
      await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
      expect(await boardHeight(page)).toBeGreaterThanOrEqual(300);

      const own = page.locator('[data-testid="player"].you');
      const row = await own.boundingBox();
      expect(row?.height ?? 0).toBeLessThanOrEqual(64);
      await expect(own.getByTestId('zapas')).not.toBeInViewport();
      await own.locator('.avatar-menu').click();
      await expect(own.locator('.avatar-menu')).toHaveAttribute('aria-expanded', 'true');
      await expect(own.getByTestId('zapas')).toBeInViewport();
      await expect(own.locator('.mute-toggle')).toHaveCount(0);
      await own.locator('.avatar-menu').click();
      await expect(own.getByTestId('zapas')).not.toBeInViewport();

      await roll.click();
      await expect(page.getByRole('button', { name: /^Купити за / })).toBeVisible(SETTLED);
      await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
      expect(await boardHeight(page)).toBeGreaterThanOrEqual(300);

      await page.getByRole('button', { name: 'Не купувати' }).click();
      await expect(
        page.getByTestId('auction').getByRole('heading', { name: 'Аукціон' }),
      ).toBeVisible();
      await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
      expect(await boardHeight(page)).toBeGreaterThanOrEqual(300);
    } finally {
      await context.close();
    }
  });
}

test('640×360 (landscape phone): «Запас» on a tap of the own avatar', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 640, height: 360 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click({ timeout: 20_000 });
    await expect(page.locator('main.screen.match.phoneLandscape')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
      timeout: 20_000,
    });
    const own = page.locator('[data-testid="player"].you');
    await expect(own.getByTestId('zapas')).not.toBeInViewport();
    await own.locator('.avatar-menu').click();
    await expect(own.getByTestId('zapas')).toBeInViewport();
    await own.locator('.avatar-menu').click();
    await expect(own.getByTestId('zapas')).not.toBeInViewport();
  } finally {
    await context.close();
  }
});
