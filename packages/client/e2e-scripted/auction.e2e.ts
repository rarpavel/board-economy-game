/**
 * #52 with known dice: the scripted server (every roll 1 + 2, host first) puts the host on cell 3, a free property,
 * on the first roll. Declining it opens the auction card; the host opens the bidding and the result comes back as a
 * toast. Replaces the dice-luck loop of e2e/auction.e2e.ts, which can go a whole run without a free property.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

test('declining a purchase runs an auction to a result (scripted dice)', async ({ browser }) => {
  // Round 2 C1: the cards wait for the board, which takes longer on a CI runner's software GL.
  test.setTimeout(90_000);
  const context = await browser.newContext();
  try {
    const errors: string[] = [];
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click();

    await page.getByRole('button', { name: 'Кинути', exact: true }).click({ timeout: 20_000 });
    // Round 2 C1: the buy card shows once the board has played the roll (or after the hold cap on a slow runner).
    await expect(page.getByRole('button', { name: /^Купити за / })).toBeVisible(SETTLED);
    await page.getByRole('button', { name: 'Не купувати' }).click();

    const card = page.getByTestId('auction');
    await expect(card.getByRole('heading', { name: 'Аукціон' })).toBeVisible();
    // A bot can bid first on a slow runner: then the first raise stands in for the opening bid.
    await card
      .getByRole('button', { name: /^(Почати з|Підняти ставку до) / })
      .first()
      .click();
    // The bid also lands in the journal and the polite live region: any visible copy will do (strict mode).
    await expect(
      page
        .getByText(/^(Ставка .+, .+|Продано: |Ти купуєш за )/)
        .filter({ visible: true })
        .first(),
    ).toBeVisible();
    await expect(page.getByTestId('toast')).toHaveText(
      /^(Продано: .+ · .+|Ти купуєш за .+|Ставок немає, об'єкт вільний)$/,
      { timeout: 30_000 },
    );
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
