/** Spec §14, UX v2 §8 row 11: the sheet's «Журнал» tab lists the match events as text, newest first. */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('the journal tab shows «Твій хід» and the own roll; «Моє майно» comes back', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 360, height: 760 } });
  const page = await context.newPage();
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();

  const roll = page.getByRole('button', { name: 'Кинути', exact: true });
  await expect(roll).toBeVisible({ timeout: 60_000 });
  // UI redesign M1: the dock's «Журнал» opens the sheet on its journal tab.
  await page.getByTestId('dock-journal').click();
  await expect(page.getByRole('tab', { name: 'Журнал' })).toHaveAttribute('aria-selected', 'true');
  const journal = page.getByTestId('journal');
  await expect(journal.locator('li').first()).toHaveText(/^Твій хід/);
  const manage = page.getByTestId('manage');
  await expect(manage).toBeHidden();

  // The own roll: «<own nick>: a і b, клітинка: …» goes on top. A buy card after the roll is a decision and closes the sheet
  // (UI redesign M1); the dock's «Журнал» opens it again.
  await roll.click();
  // Only the own player's lines: bots may roll after a random roll ends the turn, and a double rolls again.
  // Round-2 audit H7: lines name the seat by its nick, the one the own chip shows.
  const own = (await page.locator('[data-testid="player"].you .nick').textContent()) ?? '';
  const escaped = own.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rolls = journal
    .locator('li')
    .filter({ hasText: new RegExp(`^${escaped}: \\d і \\d, клітинка: `) });
  await expect(async () => {
    if ((await journal.count()) === 0) await page.getByTestId('dock-journal').click();
    await expect(rolls).not.toHaveCount(0, { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });

  // «Моє майно» comes back: from its tab, or from the dock if a decision closed the sheet meanwhile.
  await expect(async () => {
    const tab = page.getByRole('tab', { name: 'Моє майно' });
    if (await tab.isVisible()) await tab.click({ timeout: 1_000 });
    else await page.getByTestId('dock-property').click({ timeout: 1_000 });
    await expect(manage).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await expect(journal).toHaveCount(0);
  await context.close();
});
