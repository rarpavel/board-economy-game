/**
 * #52: a declined purchase opens the auction card for every bidder; the host opens the bidding and the result
 * comes back as a toast. Dice are the server's, so the host plays turns until a free property comes up.
 */
import { expect, test } from '@playwright/test';

test('declining a purchase runs an auction to a result', async ({ browser }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  const page = await (await browser.newContext()).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();

  const card = page.getByTestId('auction');
  const toast = page.getByTestId('toast');
  const turnButton = page.getByRole('button', { name: /^(Кинути|Кинути ще|Завершити хід)$/ });
  const toAuction = page.getByRole('button', { name: 'На аукціон' });
  let sawCard = false;
  let bid = false;

  const deadline = Date.now() + 130_000;
  while (Date.now() < deadline) {
    const result = (await toast.textContent()) ?? '';
    if (sawCard && /^(Продано: .+ · .+|Ставок немає, об'єкт вільний)$/.test(result)) break;
    if (await card.isVisible()) {
      sawCard = true;
      await expect(card.getByRole('heading', { name: 'Аукціон' })).toBeVisible();
      const start = card.getByRole('button', { name: /^Почати з / });
      if (
        !bid &&
        (await start.isVisible()) &&
        (await start.getAttribute('aria-disabled')) !== 'true'
      ) {
        await start.click();
        bid = true;
        // The high bid shows in large text (or the bot already closed the auction).
        await expect(page.getByText(/^(Ставка .+, \d|Продано: )/)).toBeVisible();
      }
    } else if (await toAuction.isVisible()) {
      await toAuction.click();
    } else if (await turnButton.first().isVisible()) {
      await turnButton.first().click();
    }
    await page.waitForTimeout(250);
  }

  expect(sawCard).toBe(true);
  await expect(toast).toHaveText(/^(Продано: .+ · .+|Ставок немає, об'єкт вільний)$/);
  if (bid) await expect(toast).toHaveText(/^Продано: /);
  expect(errors).toEqual([]);
});
