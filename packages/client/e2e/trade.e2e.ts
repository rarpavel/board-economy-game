/**
 * #53: the host buys a holding, drafts a trade with the bot, sees the 67% rule hold «Надіслати» back, then sends a
 * fair offer and gets the outgoing card or the bot's answer. Dice are the server's, so the host plays turns until it
 * owns something.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('draft a trade: one holding a side, the 67% rule, then send', async ({ browser }) => {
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
  // On a slow runner the role pick can time out first; the room then picks a role, which is fine here.
  await page
    .locator('.role-card')
    .first()
    .click({ timeout: 8000 })
    .catch(() => undefined);

  const buy = page.getByRole('button', { name: /^Купити за / });
  // «Карантин» on the way: without its roll each of the three attempts waits out the turn's whole clock.
  const turnButton = page.getByRole('button', {
    name: /^(Кинути|Кинути ще|Кинути на дубль|Завершити хід)$/,
  });
  const pass = page.getByTestId('auction').getByRole('button', { name: 'Пас' });
  const draft = page.getByTestId('trade-draft');
  const giveSide = draft.getByRole('group', { name: 'Даєш' });
  // An event card with a choice («Час додому» and the like) holds the turn until an option is taken.
  const choice = page
    .getByTestId('choice-card')
    .locator('.choice-options button:not([aria-disabled=true])');

  let owns = false;
  const deadline = Date.now() + 240_000;
  while (Date.now() < deadline && !owns) {
    // Buttons can go away between two checks (the bot acts too), so a click that misses is just retried.
    const tap = (l: typeof buy): Promise<void> => l.click({ timeout: 1000 }).catch(() => undefined);
    if (
      (await buy.isVisible()) &&
      (await buy.getAttribute('aria-disabled', { timeout: 1000 }).catch(() => 'true')) !== 'true'
    ) {
      await tap(buy);
    } else if (await choice.first().isVisible()) {
      await tap(choice.first());
    } else if (await pass.isVisible()) {
      await tap(pass);
    } else if (await turnButton.first().isVisible()) {
      await tap(turnButton.first());
    }
    await page.waitForTimeout(250);
    // Spec §25 З701: on desktop «Обмін» is a tab of the side panel, and showing it opens the draft.
    await page
      .getByRole('tab', { name: 'Обмін' })
      .click({ timeout: 1000 })
      .catch(() => undefined);
    if (await draft.isVisible()) {
      owns = (await giveSide.locator('[data-cell]').count()) > 0;
      if (!owns) await draft.getByRole('button', { name: 'Скасувати' }).click();
    }
    // Back to «Хід», where the turn's cards are (choice, auction).
    if (!owns) {
      await page
        .getByRole('tab', { name: 'Хід' })
        .click({ timeout: 1000 })
        .catch(() => undefined);
    }
  }
  expect(owns).toBe(true);

  // One holding a side: picking one greys out the rest.
  const holdings = giveSide.locator('[data-cell]');
  await holdings.first().click();
  await expect(holdings.first()).toHaveAttribute('aria-pressed', 'true');
  if ((await holdings.count()) > 1) {
    await expect(holdings.nth(1)).toHaveAttribute('aria-disabled', 'true');
    await expect(giveSide.getByText('Лише 1 власність з кожного боку')).toBeVisible();
  }

  // Nothing back is unfair: «Надіслати» stays disabled.
  const send = draft.getByRole('button', { name: 'Надіслати' });
  await expect(draft.getByTestId('trade-unfair')).toBeVisible();
  await expect(send).toHaveAttribute('aria-disabled', 'true');

  // Ask for the holding's nominal in cash: fair both ways.
  const label = (await holdings.first().textContent()) ?? '';
  const nominal = Number(label.split('·')[1]?.replace(/\D/g, ''));
  await draft.getByTestId('trade-get-cash').fill(String(nominal));
  await expect(draft.locator('.trade-fair')).toBeVisible();
  await expect(draft.getByTestId('trade-unfair')).toHaveCount(0);
  await expect(send).not.toHaveAttribute('aria-disabled', 'true');
  await send.click();

  // The offer waits for the bot, or the bot already answered.
  await expect(
    page
      .getByTestId('trade-outgoing')
      .or(page.getByTestId('toast').getByText(/^(Відхилено|Пропозиція сплила): /))
      // The answered offer is gone, so the panel is back on the turn.
      .or(page.getByRole('tab', { name: 'Хід', selected: true }))
      .first(),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
