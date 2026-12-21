/** #69: each browser profile is one guest; the token survives a reload and is shared by the tabs of the profile. */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

const token = (page: import('@playwright/test').Page): Promise<string | null> =>
  page.evaluate(() => localStorage.getItem('rollisle.session'));

test('first launch makes a guest; reload and a second tab keep it; another profile is another guest', async ({
  browser,
}) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  const code = (await page.getByTestId('room-code').textContent())?.trim() ?? '';
  expect(code).toMatch(/^[A-Z0-9]{6}$/);
  const mine = await token(page);
  expect(mine).toMatch(/^[\x21-\x7e]+$/);

  await page.reload();
  await expect(page.getByTestId('room-code')).toHaveText(code);
  expect(await token(page)).toBe(mine);

  // A second tab of the same profile joins the room as the same user: still one member, the same slot.
  const tab = await context.newPage();
  await tab.goto(`/?room=${code}`);
  await expect(tab.getByTestId('room-code')).toHaveText(code);
  expect(await token(tab)).toBe(mine);
  await expect(tab.locator('[data-testid=seat][data-kind=member]')).toHaveCount(1);

  const other = await (await browser.newContext()).newPage();
  await other.goto(`/?room=${code}`);
  await expect(other.getByTestId('room-code')).toHaveText(code);
  const theirs = await token(other);
  expect(theirs).not.toBeNull();
  expect(theirs).not.toBe(mine);
  await expect(other.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);

  await other.context().close();
  await context.close();
});
