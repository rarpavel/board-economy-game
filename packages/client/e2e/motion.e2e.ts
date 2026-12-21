/**
 * #88: animation never blocks an action. While the board still plays the roll (dice and hops, ≥ 1.4 s in the normal
 * mode), the buttons already follow the server state: a press is sent at once and the server answers.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('a button pressed while the turn still plays is sent at once', async ({ browser }) => {
  test.setTimeout(150_000);
  const context = await browser.newContext();
  try {
    const errors: string[] = [];
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click();

    const match = page.getByTestId('match');
    const roll = page.getByRole('button', { name: 'Кинути', exact: true });
    await expect(roll).toBeVisible({ timeout: 60_000 });
    await expect(match).toHaveAttribute('data-motion', 'idle', { timeout: 10_000 });
    const seqBefore = Number(await match.getAttribute('data-seq'));
    await roll.click();

    // The roll plays on the board...
    await expect(match).toHaveAttribute('data-motion', 'busy');
    // ...and the next decision is already there: buy, roll again after a double, end the turn, or a card's option.
    const next = page
      .getByRole('button', { name: /^(Купити за .+|Кинути ще|Завершити хід)$/ })
      .or(page.getByTestId('choice-card').getByRole('button'))
      .first();
    await next.waitFor({ timeout: 1_000 });
    const seqRolled = Number(await match.getAttribute('data-seq'));
    expect(seqRolled).toBeGreaterThan(seqBefore);
    await next.click({ timeout: 2_000 });
    await expect
      .poll(async () => Number(await match.getAttribute('data-seq')), { timeout: 5_000 })
      .toBeGreaterThan(seqRolled);
    // The server took the action while the board was still playing the roll (dice and hops last ≥ 1.4 s).
    expect(await match.getAttribute('data-motion')).toBe('busy');
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
