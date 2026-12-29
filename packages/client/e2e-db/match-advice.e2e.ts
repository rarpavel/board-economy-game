/**
 * Spec §25 З970: a real match, kept by the server, asked for advice in the profile: nothing comes before the tap, then
 * the replay and the bots' code do, and a match of one roll honestly has no advice. The advice itself is in
 * packages/bots advice.test.ts and src/advice/matchAdvice.test.tsx.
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

test('a past match is asked for advice on the tap, and only then', async ({ page }) => {
  test.setTimeout(150_000);
  page.setDefaultTimeout(20_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const matchId = await finished(page);
  // The list keeps counted matches only, and this one is too short for it; the match and its replay are real.
  await page.route('**/api/profile/matches', (r) =>
    r.fulfill({
      json: {
        matches: [{ matchId, place: 4, xp: 0, people: 1, finishedAt: '2026-12-20T18:00:00.000Z' }],
      },
    }),
  );
  const asked: string[] = [];
  page.on('request', (r) => {
    if (/\/replay$|\/bots\/src\//.test(new URL(r.url()).pathname)) asked.push(r.url());
  });
  await page.getByRole('button', { name: 'Профіль', exact: true }).first().click();
  await page.getByTestId('history-row').getByRole('button').click();
  const open = page.getByTestId('advice-open');
  await expect(open).toBeVisible();
  expect(asked).toEqual([]);
  await open.click();
  await expect(page.getByTestId('advice-none')).toBeVisible({ timeout: 30_000 });
  await expect(open).toHaveCount(0);
  expect(asked.some((url) => url.endsWith('/replay'))).toBe(true);
  expect(asked.some((url) => url.includes('/bots/src/advice.ts'))).toBe(true);
  expect(errors).toEqual([]);
});
