/**
 * #79 decision 1 (stage 4): the dev pack ua/1.1.0 puts each character's portrait on the role cards and the card's
 * illustration on the event card.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('role cards show portraits and an event card shows its art', async ({ browser }) => {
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

  const portraits = page.locator('.role-card img.role-portrait');
  await expect(portraits).toHaveCount(2, { timeout: 20_000 });
  for (const img of await portraits.all())
    expect(await img.evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({ path: test.info().outputPath('role-pick.png') });
  await page.locator('.role-card').first().click();

  const art = page
    .getByTestId('event-card')
    .or(page.getByTestId('choice-card'))
    .locator('img.card-art');
  const choice = page
    .getByTestId('choice-card')
    .locator('.choice-options button:not([aria-disabled=true])');
  const square = page.getByTestId('square-cells').getByRole('button');
  const turnButton = page.getByRole('button', {
    name: /^(Кинути|Кинути ще|Кинути на дубль|Завершити хід|Не купувати|Сплатити)$/,
  });
  const pass = page.getByTestId('auction').getByRole('button', { name: 'Пас' });

  let seen = false;
  const deadline = Date.now() + 140_000;
  while (Date.now() < deadline && !seen) {
    if (await art.first().isVisible()) {
      seen = (await art.first().evaluate((i) => (i as HTMLImageElement).naturalWidth)) > 0;
      if (seen) await page.screenshot({ path: test.info().outputPath('event-card.png') });
    } else if (await square.first().isVisible()) {
      await square.first().click();
    } else if (await choice.first().isVisible()) {
      await choice.first().click();
    } else if (await pass.isVisible()) {
      await pass.click();
    } else if (await turnButton.first().isVisible()) {
      const b = turnButton.first();
      if ((await b.getAttribute('aria-disabled')) !== 'true') await b.click();
    }
    await page.waitForTimeout(200);
  }
  expect(seen).toBe(true);
  expect(errors).toEqual([]);
});
