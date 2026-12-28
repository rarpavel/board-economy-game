/**
 * #52: a declined purchase opens the auction card for every bidder; the host opens the bidding and the result
 * comes back as a toast. Dice are the server's, so the host plays turns until a free property comes up.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('declining a purchase runs an auction to a result', async ({ browser }) => {
  test.setTimeout(270_000);
  const errors: string[] = [];
  const page = await (await browser.newContext()).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  // Nightly 25–26.12: the role cards went away under the click (the offer ended with a role picked for this seat) and
  // the click, which had no bound, waited for them for the whole test. Any role does here, but the offer must be over.
  await page
    .locator('.role-card')
    .first()
    .click({ timeout: 20_000 })
    .catch(() => expect(page.locator('.role-card')).toHaveCount(0));

  const card = page.getByTestId('auction');
  const toast = page.getByTestId('toast');
  // «Карантин» on the way: without its roll each of the three attempts waits out the turn's whole clock.
  const turnButton = page.getByRole('button', {
    name: /^(Кинути|Кинути ще|Кинути на дубль|Завершити хід)$/,
  });
  const toAuction = page.getByRole('button', { name: 'Не купувати' });
  // An event card with a choice («Взяти 50» / «Тягнути ще картку») holds the turn until an option is taken.
  const choice = page
    .getByTestId('choice-card')
    .locator('.choice-options button:not([aria-disabled=true])');
  let sawCard = false;
  let bid = false;

  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    // The newest toast of the stack, if any (allTextContents does not wait for one to show).
    const result = (await toast.allTextContents())[0] ?? '';
    if (sawCard && /^(Продано: .+ · .+|Ти купуєш за .+|Ставок немає, об'єкт вільний)$/.test(result))
      break;
    // The card can close between two checks (a bot may end the auction), so each step tolerates it going away.
    if (await card.getByRole('heading', { name: 'Аукціон' }).isVisible()) {
      sawCard = true;
      const start = card.getByRole('button', { name: /^Почати з / });
      if (
        !bid &&
        (await start.isVisible()) &&
        (await start.getAttribute('aria-disabled', { timeout: 1000 }).catch(() => 'true')) !==
          'true'
      ) {
        bid = await start
          .click({ timeout: 1000 })
          .then(() => true)
          .catch(() => false);
        // The high bid shows in large text (or the bot already closed the auction). The same words are also in the
        // journal and the screen reader's line, so the card's own line and the toast are named, not any text.
        if (bid) {
          await expect(
            page
              .getByTestId('auction-high')
              .filter({ hasText: /^Ставка .+, .+/ })
              .or(toast.filter({ hasText: /^(Продано: |Ти купуєш за )/ }))
              .first(),
          ).toBeVisible();
        }
      }
    } else if (await choice.first().isVisible()) {
      await choice
        .first()
        .click({ timeout: 1000 })
        .catch(() => undefined);
    } else if (await toAuction.isVisible()) {
      await toAuction.click({ timeout: 1000 }).catch(() => undefined);
    } else if (await turnButton.first().isVisible()) {
      await turnButton
        .first()
        .click({ timeout: 1000 })
        .catch(() => undefined);
    }
    await page.waitForTimeout(250);
  }

  expect(sawCard).toBe(true);
  await expect(toast).toHaveText(
    /^(Продано: .+ · .+|Ти купуєш за .+|Ставок немає, об'єкт вільний)$/,
  );
  expect(errors).toEqual([]);
});
