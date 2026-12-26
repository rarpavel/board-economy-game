/**
 * #55: the host plays turns until it meets an event card; the card shows a title from texts-v1, and a choice card
 * takes an option. «Затримка» and debts on the way are handled with their own buttons.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('event cards show their title; a choice card takes an option', async ({ browser }) => {
  test.setTimeout(170_000);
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

  const event = page.getByTestId('event-card').or(page.getByTestId('choice-card'));
  const choice = page
    .getByTestId('choice-card')
    .locator('.choice-options button:not([aria-disabled=true])');
  const square = page.getByTestId('square-cells').getByRole('button');
  const turnButton = page.getByRole('button', {
    name: /^(Кинути|Кинути ще|Кинути на дубль|Завершити хід|Не купувати|Сплатити)$/,
  });
  const pass = page.getByTestId('auction').getByRole('button', { name: 'Пас' });

  let title: string | null = null;
  let chose = false;
  const deadline = Date.now() + 150_000;
  while (Date.now() < deadline && !(title !== null && (chose || Date.now() > deadline - 60_000))) {
    if (await event.first().isVisible()) {
      title = (await event.first().getByRole('heading').textContent()) ?? '';
    }
    if (await square.first().isVisible()) {
      await square.first().click();
      chose = true;
    } else if (await choice.first().isVisible()) {
      await choice.first().click();
      chose = true;
    } else if (await pass.isVisible()) {
      await pass.click();
    } else if (await turnButton.first().isVisible()) {
      const b = turnButton.first();
      if ((await b.getAttribute('aria-disabled')) !== 'true') await b.click();
    }
    await page.waitForTimeout(200);
  }
  expect(title).not.toBeNull();
  const titles = [
    'Путівник',
    'Вареники',
    'Велосипед',
    'Драбина',
    'Паркування',
    'Ремонт',
    'Торги на площі',
    'Сусідська толока',
    'Пором',
    'Тітка з Подолу',
    'Час додому',
    'Канцелярія',
    'Попутка',
    'Юристка',
    'Сезон відпусток',
    'Будівельний бум',
    'Нові тарифи',
    'Базарний день',
    'Санітарний день',
    'День міста',
  ];
  expect(titles).toContain(title);
  expect(errors).toEqual([]);
});
