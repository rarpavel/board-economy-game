/**
 * #54: «Моє майно» mortgages and redeems a bought holding; «Вийти» (in «☰» since UI redesign M4b) asks in a modal with «Скасувати».
 * Dice are the server's, so the host plays turns until it owns something.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';
import { ask, confirmExit } from './matchMenu.ts';

test('mortgage and redeem from «Моє майно», then leave the match', async ({ browser }) => {
  // A turn with «Запас» can run past two minutes before the host owns something (dice are the server's).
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
  await page.locator('.role-card').first().click();

  const buy = page.getByRole('button', { name: /^Купити за / });
  // «Карантин» on the way: without its roll each of the three attempts waits out the turn's whole clock.
  const turnButton = page.getByRole('button', {
    name: /^(Кинути|Кинути ще|Кинути на дубль|Завершити хід)$/,
  });
  const pass = page.getByTestId('auction').getByRole('button', { name: 'Пас' });
  const property = page.getByTestId('property');
  const mortgage = property.getByRole('button', { name: /^Заставити · \+/ });
  // An event card with a choice («Взяти 50» / «Тягнути ще картку») holds the turn until an option is taken.
  const choice = page
    .getByTestId('choice-card')
    .locator('.choice-options button:not([aria-disabled=true])');

  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline) {
    if ((await buy.isVisible()) && (await buy.getAttribute('aria-disabled')) !== 'true') {
      await buy.click();
      await expect(buy).toHaveCount(0);
      // Mortgage on one's own turn, outside any interrupt.
      // UI redesign M4c: on desktop «Моє майно» is a tab of the side panel.
      if (!(await property.isVisible())) {
        await page.getByRole('tab', { name: 'Моє майно' }).click();
      }
      if (await mortgage.first().isVisible()) break;
    } else if (await choice.first().isVisible()) {
      await choice
        .first()
        .click({ timeout: 1000 })
        .catch(() => undefined);
    } else if (await pass.isVisible()) {
      await pass.click();
    } else if (await turnButton.first().isVisible()) {
      // Round 2 fix C1: the button stays disabled while the board plays the roll and then goes; a missed click retries.
      await turnButton
        .first()
        .click({ timeout: 1000 })
        .catch(() => undefined);
    }
    await page.waitForTimeout(250);
  }
  await expect(mortgage.first()).toBeVisible();
  const row = property
    .locator('li')
    .filter({ has: page.getByRole('button', { name: /^Заставити · \+/ }) })
    .first();
  const cell = await row.getAttribute('data-cell');
  await mortgage.first().click();
  const redeem = property
    .locator(`li[data-cell="${cell}"]`)
    .getByRole('button', { name: /^Викупити · −/ });
  await expect(redeem).toBeVisible();
  await redeem.click();
  await expect(
    property.locator(`li[data-cell="${cell}"]`).getByRole('button', { name: /^Заставити · \+/ }),
  ).toBeVisible();

  // «Вийти» asks first; «Скасувати» keeps the match.
  // UI redesign M4b: from «☰», in a modal.
  await ask(page, 'Вийти');
  await expect(page.getByTestId('match-confirm')).toContainText(
    'Повернутися не можна, за тебе гратиме бот, місце останнє',
  );
  await page.getByTestId('match-confirm-cancel').click();
  await expect(page.getByTestId('match')).toBeAttached();
  await confirmExit(page, 'Вийти');
  await expect(page.getByRole('button', { name: 'Створити кімнату' })).toBeVisible();
  expect(errors).toEqual([]);
});
