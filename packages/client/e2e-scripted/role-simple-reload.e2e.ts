/**
 * Spec §25 З633: a match whose waiting room had a newcomer marks the simple roles after a reload of the page too. This
 * server has no database, so it knows no newcomers: the test writes what the device keeps of such a room.
 */
import { expect, test } from '@playwright/test';

test('a reloaded page marks the simple roles of a newcomer’s match', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    const pick = page.getByTestId('role-pick');
    await expect(pick.locator('.role-name')).toHaveCount(2, { timeout: 30_000 });
    const names = await pick.locator('.role-name').allInnerTexts();
    const simple = names.filter((n) => /Будівельник|Логіст|Мандрівник/.test(n)).length;
    expect(simple).toBeGreaterThan(0);
    await expect(pick.locator('.role-simple')).toHaveCount(0);
    await page.evaluate(() => {
      const joined = localStorage.getItem('rollisle.matches.joined');
      if (joined === null) throw new Error('the match is not remembered as joined');
      localStorage.setItem('rollisle.matches.newcomer', joined);
    });
    await page.reload();
    await expect(pick.locator('.role-simple')).toHaveCount(simple, { timeout: 30_000 });
  } finally {
    await context.close();
  }
});
