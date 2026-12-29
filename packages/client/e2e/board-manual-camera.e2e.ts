/**
 * Round 2 plan H15 (spec v9 §13 D28): a zoom by hand switches the board's own camera off until «Центрувати» or the
 * viewer's own turn. Before, every bot turn sent the camera back to the whole island. The phone shows «Центрувати»
 * under «+» and «−» while zoomed in.
 */
import { expect, test, type Page } from '@playwright/test';
import { watchBotTurnZoom } from './botTurnZoom.ts';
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

  // Zoomed in by hand as the bot's turn begins, by the page itself: at the end of the own turn the room may pass the turn
  // on (D266), and on a slow runner the bot's turn was over before the test's press on «+» (issue 341).
  const botTurnZoom = await watchBotTurnZoom(page, await match.getAttribute('data-seat'), true);

  // Own turn: roll and play it out, buying what is landed on (no auction, which would need bids).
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
      if (shown) await button.click();
      break;
    }
    sent = await seqOf();
    await button.click();
  }

  // The bot's whole turn plays; the camera stays where the player put it. Sampled while the state gives the turn to
  // the bot: the viewer's own turn (which comes in the state before the board plays it) takes the camera back.
  const { lowest, samples, centre: centreShown } = await botTurnZoom();
  expect(samples).toBeGreaterThan(10);
  expect(lowest).toBeGreaterThan(1.1);
  expect(centreShown).toBe(true);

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
