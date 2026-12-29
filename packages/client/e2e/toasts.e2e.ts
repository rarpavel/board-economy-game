/** Issue 174: a room notice becomes a §4.12 toast. Not picking a role lets the role pick time out. */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('a role pick that times out says which role the room picked', async ({ browser }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await expect(page.locator('.role-card')).toHaveCount(2);

  await expect(page.getByTestId('toast')).toHaveText(/^Роль обрано випадково: \S+/, {
    // The e2e server gives 30 s to pick (ROLE_PICK_MIN_SEC, playwright.config.ts).
    timeout: 45_000,
  });
  expect(errors).toEqual([]);
  await context.close();
});
