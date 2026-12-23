/** Scenario audit r1 group 3 M1: after a reload the match journal starts from the room's last events, not empty. */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

async function openJournal(page: Page): Promise<void> {
  if ((await page.getByTestId('journal').count()) === 0)
    await page.getByTestId('dock-journal').click({ timeout: 1_000 });
}

test('a reload keeps the journal: the own roll is still there', async ({ browser }) => {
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
  await roll.click();

  // The own roll line, «<own nick>: a і b, клітинка: …», as the journal shows it before the reload.
  const own = (await page.locator('[data-testid="player"].you .nick').textContent()) ?? '';
  const escaped = own.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const rollLine = new RegExp(`^${escaped}: \\d і \\d, клітинка: `);
  const journal = page.getByTestId('journal');
  let line = '';
  await expect(async () => {
    await openJournal(page);
    line =
      (await journal
        .locator('li')
        .filter({ hasText: rollLine })
        .first()
        .textContent({ timeout: 1_000 })) ?? '';
    expect(line).not.toBe('');
  }).toPass({ timeout: 20_000 });

  const before = await page.getByTestId('match').getAttribute('data-seat');
  await page.reload();
  await expect(page.getByTestId('match')).toHaveAttribute('data-seat', before ?? '');
  await expect(async () => {
    await openJournal(page);
    await expect(journal.locator('li').filter({ hasText: line })).not.toHaveCount(0, {
      timeout: 1_000,
    });
  }).toPass({ timeout: 20_000 });
  await context.close();
});
