/**
 * #96 with «Підказки» on (the config turns them off for the older tests): the first buy card carries the L01 line
 * (D61), and on 360×560 the landing cell still stays above the taller card (Z1, #92).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

test('the first buy card shows L01 and keeps the landing cell in view', async ({ browser }) => {
  test.setTimeout(60_000);
  const context = await browser.newContext({ viewport: { width: 360, height: 560 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await page.evaluate(() => localStorage.setItem('rl.hints', '1'));
    await page.reload();
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click();
    await page.getByRole('button', { name: 'Кинути', exact: true }).click({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: /^Купити за / })).toBeVisible();
    const line = page.getByTestId('buy-card').getByTestId('card-hint');
    await expect(line).toHaveText('Купи, і рента з інших піде тобі');
    await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);

    const seat = Number(await page.getByTestId('match').getAttribute('data-seat'));
    const card = await page.getByTestId('action-bar').locator('.rl-card').boundingBox();
    const token = await page.evaluate(
      (s) =>
        (
          window as unknown as {
            __rollisleBoard: { tokenOnPage: (seat: number) => { x: number; y: number } | null };
          }
        ).__rollisleBoard.tokenOnPage(s),
      seat,
    );
    expect(card).not.toBeNull();
    expect(token).not.toBeNull();
    if (card === null || token === null) return;
    expect(token.y).toBeLessThan(card.y);
  } finally {
    await context.close();
  }
});
