/**
 * Re-audit r3 i2 M6 (spec v9 §13 D28): the camera that came to a picked cell stays on it through the bots' turn
 * while the cell's card is open; before, the next bot event sent it back to the whole island in about 2 s. Putting
 * the card away brings the whole board back.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

interface Hooks {
  zoom: () => number;
  cellOnPage: (cell: number) => { x: number; y: number } | null;
}

function zoom(page: Page): Promise<number> {
  return page.evaluate(
    () => (window as unknown as { __rollisleBoard?: Hooks }).__rollisleBoard?.zoom() ?? 0,
  );
}

test('a picked cell keeps its zoom through the bot turn while its card is open', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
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
  await expect(match).toHaveAttribute('data-motion', 'idle', { timeout: 20_000 });

  const me = await match.getAttribute('data-seat');
  const botsTurn = (): Promise<boolean> =>
    page.evaluate((seat) => {
      const row = document.querySelector('[data-testid="player"][aria-current="step"]');
      return row !== null && row.getAttribute('data-seat') !== seat;
    }, me);
  // Own turn: roll and play it out, buying what is landed on. «Завершити хід» shows only when something is left to do
  // (D267); otherwise the room ends the turn by itself.
  const seqOf = async (): Promise<number> => Number(await match.getAttribute('data-seq'));
  let sent = await seqOf();
  await roll.click();
  const next = page
    .getByRole('button', { name: /^(Купити за .+|Кинути ще|Завершити хід)$/ })
    .or(page.getByTestId('choice-card').getByRole('button').first());
  for (let i = 0; i < 12; i++) {
    await expect.poll(seqOf, { timeout: 20_000 }).toBeGreaterThan(sent);
    // The next decision, or the bot's turn as soon as it begins (the tap below must come before the board plays it).
    await expect
      .poll(async () => (await botsTurn()) || (await next.first().isVisible()), {
        timeout: 60_000,
        intervals: [100],
      })
      .toBe(true);
    if (await botsTurn()) break;
    await expect(page.getByTestId('action-bar')).not.toHaveAttribute('aria-busy', 'true', {
      timeout: 20_000,
    });
    await expect(match).toHaveAttribute('data-motion', 'idle', { timeout: 20_000 });
    const button = next.first();
    if (!(await button.isVisible())) continue;
    const name = (await button.textContent()) ?? '';
    sent = await seqOf();
    await button.click();
    if (name.includes('Завершити хід')) break;
  }

  // The bot's turn has begun: pick a cell before the board plays it.
  await expect.poll(botsTurn, { timeout: 20_000 }).toBe(true);
  await expect(match).toHaveAttribute('data-motion', 'idle', { timeout: 20_000 });
  const p = await page.evaluate(() =>
    (window as unknown as { __rollisleBoard: Hooks }).__rollisleBoard.cellOnPage(12),
  );
  if (p === null) throw new Error('no cell 12');
  await page.touchscreen.tap(p.x, p.y);
  const card = page.getByTestId('cell-card');
  await expect(card).toBeVisible();
  await expect.poll(() => zoom(page)).toBeGreaterThan(1.1);

  // The bot plays its turn; the camera stays on the pick while the card is open.
  let lowest = Infinity;
  let samples = 0;
  await expect
    .poll(
      async () => {
        const z = await zoom(page);
        if (!(await botsTurn())) return true;
        lowest = Math.min(lowest, z);
        samples++;
        return false;
      },
      { timeout: 90_000, intervals: [100] },
    )
    .toBe(true);
  expect(samples).toBeGreaterThan(10);
  expect(lowest).toBeGreaterThan(1.1);
  await expect(card).toBeVisible();

  // The card put away: the whole board again (Esc skips the board's motion while it plays).
  await expect(match).toHaveAttribute('data-motion', 'idle', { timeout: 20_000 });
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect.poll(() => zoom(page)).toBeLessThan(1.01);
  await context.close();
});
