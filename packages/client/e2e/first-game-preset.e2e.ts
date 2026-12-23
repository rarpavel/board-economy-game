/**
 * #95 decisions 1, 2 and 5: «Так, почати навчальну партію» opens the room's «Перша гра» preset (UI redesign S10: at once). The newcomer sees «Твоя роль:
 * Будівельник» instead of the role pick, then the goal card «Мета» with the match's 20 min, whose «Кинути» rolls.
 */
import { expect, test } from '@playwright/test';

test('first game: role card, goal card, «Кинути» rolls', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 360, height: 640 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('button', { name: 'Українська' }).click();
    await page.getByTestId('birth-month').selectOption('3');
    await page.getByTestId('birth-year').selectOption('2000');
    await page.getByRole('button', { name: 'Далі' }).click();
    await expect(page.getByRole('heading', { name: 'Як тебе звати в грі?' })).toBeVisible();
    await page.getByRole('button', { name: 'Далі' }).click();
    await page.getByRole('button', { name: 'Так, почати навчальну партію' }).click();

    await expect(page.getByTestId('first-role')).toContainText('Твоя роль: Будівельник', {
      timeout: 20_000,
    });
    await expect(page.locator('.role-card')).toHaveCount(0);

    const goal = page.getByTestId('goal-card');
    // Up to three bots move first, about 2 s per action.
    await expect(goal).toBeVisible({ timeout: 60_000 });
    await expect(goal).toContainText('Коли годинник дійде до 20 хв');
    const seq = Number(await page.getByTestId('match').getAttribute('data-seq'));
    await goal.getByRole('button', { name: 'Кинути' }).click();
    await expect(goal).toHaveCount(0);
    await expect
      .poll(async () => Number(await page.getByTestId('match').getAttribute('data-seq')))
      .toBeGreaterThan(seq);
  } finally {
    await context.close();
  }
});
