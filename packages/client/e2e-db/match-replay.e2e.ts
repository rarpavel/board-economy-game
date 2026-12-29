/**
 * Spec §25 З790: a real match, kept by the server, watched by turns on its board: forward, back, to the end; the system
 * «back» closes the replay alone. A stranger's request for it is refused in server match-replay.db.test.ts.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

/** Plays one roll, surrenders, and returns the id of the match (from the results' own request). */
async function finished(page: Page): Promise<string> {
  const story = page.waitForRequest(/\/api\/profile\/matches\/[^/]+\/story$/, { timeout: 100_000 });
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click({ timeout: 20_000 });
  // A match in which no person made a turn does not count (З458), so roll once.
  const roll = page.getByRole('button', { name: 'Кинути', exact: true });
  await expect(roll).toBeEnabled({ timeout: 60_000 });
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
  return decodeURIComponent(id ?? '');
}

for (const [width, height] of [
  [390, 844],
  [1280, 720],
] as const) {
  test(`${width}×${height}: a past match by turns`, async ({ browser }) => {
    test.setTimeout(150_000);
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    try {
      const matchId = await finished(page);
      // The list keeps counted matches only, and this one is too short for it; the match and its replay are real.
      await page.route('**/api/profile/matches', (r) =>
        r.fulfill({
          json: {
            matches: [
              { matchId, place: 4, xp: 0, people: 1, finishedAt: '2026-12-20T18:00:00.000Z' },
            ],
          },
        }),
      );
      await page.getByRole('button', { name: 'Профіль', exact: true }).first().click();
      await page.getByTestId('history-row').getByRole('button').click();
      await page.getByTestId('watch-match').click();
      const replay = page.getByTestId('replay');
      const at = replay.getByTestId('replay-at');
      const next = replay.getByTestId('replay-next');
      await expect(at).toHaveText('Початок партії');
      await expect(replay.locator('canvas')).toBeVisible({ timeout: 20_000 });
      await expect(replay.getByTestId('player')).toHaveCount(2);
      await expect(next).not.toHaveAttribute('aria-disabled', 'true', { timeout: 20_000 });
      await next.click();
      await expect(at).toHaveText(/^Хід 1 з \d+$/);
      await expect(replay.getByTestId('replay-motion')).toHaveAttribute('data-motion', 'idle', {
        timeout: 30_000,
      });
      await expect(replay.locator('.replay-log li').first()).toBeVisible({
        timeout: 20_000,
      });
      await page.screenshot({ path: test.info().outputPath('turn.png') });
      await replay.getByTestId('replay-prev').click();
      await expect(at).toHaveText('Початок партії');
      await replay.getByRole('slider').focus();
      await page.keyboard.press('End');
      await expect(at).toHaveText('Кінець партії');
      await expect(next).toHaveAttribute('aria-disabled', 'true');
      await expect(next).toBeInViewport({ ratio: 0.99 });
      expect(await replay.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);

      await page.goBack();
      await expect(replay).toHaveCount(0);
      await expect(page.getByTestId('past-match')).toBeVisible();
      await page.goBack();
      await expect(page.getByTestId('past-match')).toHaveCount(0);
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
