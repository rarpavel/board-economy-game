/**
 * #88, round 2 fix C1: animation never blocks an action, and the next decision shows once the board has played the
 * roll, not before the dice land. While the board still plays the roll (dice and hops, ≥ 1.4 s in the normal mode)
 * «Кинути» stays disabled; a skip (Esc) shows the next decision at once, and a press is sent at once.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('the next decision waits for the roll on the board, a skip shows it at once', async ({
  browser,
}) => {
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

    // The roll plays on the board, and the next decision waits for it: «Кинути» stays, disabled.
    await expect(match).toHaveAttribute('data-motion', 'busy');
    const next = page
      .getByRole('button', { name: /^(Купити за .+|Кинути ще|Завершити хід)$/ })
      .or(page.getByTestId('choice-card').getByRole('button'))
      .first();
    await expect(roll).toHaveAttribute('aria-disabled', 'true');
    await expect(next).toBeHidden();
    // A skip shows the final state, and the decision with it once the camera has eased there (well before the roll's
    // own ≥ 1.4 s plus the camera).
    await page.keyboard.press('Escape');
    // D267: with nothing left to do after the roll there is no decision; the room ends the turn by itself.
    const decided = await next
      .waitFor({ timeout: 2_500 })
      .then(() => true)
      .catch(() => false);
    const seqRolled = Number(await match.getAttribute('data-seq'));
    expect(seqRolled).toBeGreaterThan(seqBefore);
    if (decided) await next.click({ timeout: 2_000 });
    await expect
      .poll(async () => Number(await match.getAttribute('data-seq')), {
        timeout: decided ? 5_000 : 15_000,
      })
      .toBeGreaterThan(seqRolled);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
