/**
 * Spec §25 З751: the seats of a real match have the same colours in its replay as they had while it was played. The
 * turn order is drawn, so the player (always the room's first colour) sits first only in one match of four.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

/** Plays one roll at a full table, surrenders; the match's id and the colours its seats had on the screen. */
async function finished(page: Page): Promise<{ id: string; colours: string[] }> {
  const story = page.waitForRequest(/\/api\/profile\/matches\/[^/]+\/story$/, { timeout: 100_000 });
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click({ timeout: 20_000 });
  // A match in which no person made a turn does not count (З458), so roll once.
  const roll = page.getByRole('button', { name: 'Кинути', exact: true });
  await expect(roll).toBeEnabled({ timeout: 60_000 });
  const colours = await seatColours(page.getByTestId('player'));
  await roll.click();
  await page.waitForTimeout(1_500);
  const menu = page.getByTestId('menu-open');
  if ((await menu.count()) > 0) {
    await menu.click();
    await page
      .getByTestId('match-menu')
      .getByRole('button', { name: 'Здатися', exact: true })
      .click();
    await page.getByTestId('match-confirm-confirm').click();
  } else {
    await page.getByRole('button', { name: 'Здатися', exact: true }).click();
    await page.locator('.consequence').getByRole('button', { name: 'Здатися' }).click();
  }
  const id = /matches\/([^/]+)\/story$/.exec((await story).url())?.[1];
  // Off the results first: a reload would come back into the finished match. The XP and the level come in while the
  // results stand and move the button, so a click may miss it.
  const home = page.getByRole('button', { name: 'Профіль', exact: true }).first();
  const leave = page.getByTestId('results').getByRole('button', { name: 'На головну' });
  await expect(async () => {
    if (await leave.isVisible()) await leave.click({ timeout: 2_000 });
    await expect(home).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  return { id: decodeURIComponent(id ?? ''), colours };
}

/** The colour drawn for each seat, in seat order. */
async function seatColours(players: Locator): Promise<string[]> {
  await expect(players).toHaveCount(4);
  return players.evaluateAll((els) =>
    els
      .sort((a, b) => Number(a.getAttribute('data-seat')) - Number(b.getAttribute('data-seat')))
      .map((el) => /var\(--player-\d\)/.exec(el.innerHTML)?.[0] ?? ''),
  );
}

test('a replay has the colours of the match', async ({ browser }) => {
  test.setTimeout(150_000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  try {
    const { id, colours } = await finished(page);
    expect(new Set(colours).size).toBe(4);
    expect(colours).toContain('var(--player-1)');
    // The list keeps counted matches only, and this one is too short for it; the match and its replay are real.
    await page.route('**/api/profile/matches', (r) =>
      r.fulfill({
        json: {
          matches: [
            { matchId: id, place: 4, xp: 0, people: 1, finishedAt: '2026-12-20T18:00:00.000Z' },
          ],
        },
      }),
    );
    await page.getByRole('button', { name: 'Профіль', exact: true }).first().click();
    await page.getByTestId('history-row').getByRole('button').click();
    await page.getByTestId('watch-match').click();
    const replay = page.getByTestId('replay');
    expect(await seatColours(replay.getByTestId('player'))).toEqual(colours);
    await expect(replay.getByTestId('replay-next')).not.toHaveAttribute('aria-disabled', 'true', {
      timeout: 20_000,
    });
    await page.screenshot({ path: test.info().outputPath('replay.png') });
  } finally {
    await context.close();
  }
});
