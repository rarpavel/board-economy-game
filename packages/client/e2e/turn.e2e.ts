/** #51: role pick from two roles, then the host rolls and the journal moves on; buttons follow the server state. */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('pick a role, roll, then buy, auction or end the turn', async ({ browser }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  const page = await (await browser.newContext()).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await expect(page.getByTestId('seats')).toHaveText('2');
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();

  const roles = page.locator('.role-card');
  await expect(roles).toHaveCount(2);
  await expect(page.getByTestId('timer')).toBeVisible();
  await roles.first().click();

  // The bot picks too; then whoever starts, the host gets «Кинути» on its turn. A bot turn with doubles and cards
  // runs well past 20 s (each bot decision waits 2 s plus the animation window), so the wait is long.
  const roll = page.getByRole('button', { name: 'Кинути', exact: true });
  await expect(roll).toBeVisible({ timeout: 60_000 });
  const seqBefore = Number(await page.getByTestId('match').getAttribute('data-seq'));
  await roll.click();
  await expect
    .poll(async () => Number(await page.getByTestId('match').getAttribute('data-seq')))
    .toBeGreaterThan(seqBefore);

  // After the roll: buy / auction, roll again after a double, or end the turn. A card with a choice or an auction
  // has its own card; where the client has no choice card yet, the room resolves the choice on its timeout (~40 s).
  await expect(
    page
      .getByRole('button', { name: /^(Купити за .+|Кинути ще|Завершити хід)$/ })
      .or(page.getByText(/^Хід: /))
      .or(page.getByTestId('auction'))
      .or(page.getByTestId('choice-card')),
  ).toBeVisible({ timeout: 45_000 });
  expect(errors).toEqual([]);
});
