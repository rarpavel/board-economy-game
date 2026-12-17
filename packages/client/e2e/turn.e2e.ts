/** #51: role pick from two roles, then the host rolls and the journal moves on; buttons follow the server state. */
import { expect, test } from '@playwright/test';

test('pick a role, roll, then buy, auction or end the turn', async ({ browser }) => {
  const errors: string[] = [];
  const page = await (await browser.newContext()).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await expect(page.getByTestId('seats')).toHaveText('2');
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();

  const roles = page.locator('.role-card');
  await expect(roles).toHaveCount(2);
  await expect(page.getByTestId('timer')).toBeVisible();
  await roles.first().click();

  // The bot picks too; then whoever starts, the host gets «Кинути» on its turn.
  const roll = page.getByRole('button', { name: 'Кинути', exact: true });
  await expect(roll).toBeVisible({ timeout: 20_000 });
  const seqBefore = Number(await page.getByTestId('match').getAttribute('data-seq'));
  await roll.click();
  await expect
    .poll(async () => Number(await page.getByTestId('match').getAttribute('data-seq')))
    .toBeGreaterThan(seqBefore);

  // After the roll: buy / auction, roll again after a double, or end the turn.
  await expect(
    page
      .getByRole('button', { name: /^(Купити за .+|Кинути ще|Завершити хід)$/ })
      .or(page.getByText(/^Хід: /)),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
