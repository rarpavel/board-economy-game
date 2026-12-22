/**
 * Round 2 plan H15 (spec v9 §13 D28): a zoom by hand switches the board's own camera off until «Центрувати» or the
 * viewer's own turn. Before, every bot turn sent the camera back to the whole island. The phone shows «Центрувати»
 * under «+» and «−» while zoomed in.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

async function zoom(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      (window as unknown as { __rollisleBoard?: { zoom: () => number } }).__rollisleBoard?.zoom() ??
      0,
  );
}

test('a zoom by hand outlasts the bot turn; «Центрувати» on the phone brings the board back', async ({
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
  const centre = page.getByTestId('zoom-centre');
  await expect(centre).toHaveCount(0);

  // Own turn: roll and play it out, buying what is landed on (no auction, which would need bids). Zoomed in by hand
  // once nothing is left but the end of the turn: «Завершити хід», or the room ending it by itself (D266).
  const seqOf = async (): Promise<number> => Number(await match.getAttribute('data-seq'));
  let sent = await seqOf();
  await roll.click();
  const next = page
    .getByRole('button', { name: /^(Купити за .+|Кинути ще|Завершити хід)$/ })
    .or(page.getByTestId('choice-card').getByRole('button').first());
  for (let i = 0; i < 12; i++) {
    // The board plays the answer to the last press before anything is judged (a press is not yet a move on the board).
    await expect.poll(seqOf, { timeout: 20_000 }).toBeGreaterThan(sent);
    await expect(page.getByTestId('action-bar')).not.toHaveAttribute('aria-busy', 'true', {
      timeout: 20_000,
    });
    await expect(match).toHaveAttribute('data-motion', 'idle', { timeout: 20_000 });
    const button = next.first();
    const shown = await button
      .waitFor({ timeout: 600 })
      .then(() => true)
      .catch(() => false);
    const name = shown ? ((await button.textContent()) ?? '') : '';
    if (!shown || name.includes('Завершити хід')) {
      await page.getByRole('button', { name: 'Наблизити' }).click();
      await expect.poll(() => zoom(page)).toBeGreaterThan(1.1);
      await expect(centre).toBeVisible();
      if (shown) await button.click();
      break;
    }
    sent = await seqOf();
    await button.click();
  }

  // The bot's whole turn plays; the camera stays where the player put it. Sampled while the state gives the turn to
  // the bot: the viewer's own turn (which comes in the state before the board plays it) takes the camera back.
  const me = await match.getAttribute('data-seat');
  const botsTurn = (): Promise<boolean> =>
    page.evaluate((seat) => {
      const row = document.querySelector('[data-testid="player"][aria-current="step"]');
      return row !== null && row.getAttribute('data-seat') !== seat;
    }, me);
  await expect.poll(botsTurn, { timeout: 20_000 }).toBe(true);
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

  // Own turn: the board has the camera again; zoom by hand once more for «Центрувати».
  await expect(roll).toBeVisible({ timeout: 30_000 });
  await expect(match).toHaveAttribute('data-motion', 'idle', { timeout: 20_000 });
  if ((await zoom(page)) < 1.1) await page.getByRole('button', { name: 'Наблизити' }).click();

  // «Центрувати» shows the whole island and hides itself.
  await centre.click();
  await expect.poll(() => zoom(page)).toBeLessThan(1.01);
  await expect(centre).toHaveCount(0);
  await context.close();
});
