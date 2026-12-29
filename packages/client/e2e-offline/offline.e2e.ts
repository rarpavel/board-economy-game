/** Spec §25 З980: a player who has opened the game before opens it without a network and plays with bots. */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { confirmExit } from '../e2e/matchMenu.ts';

/** The first visit: the worker is in charge and the copy of the game is whole (its page is written last). */
async function visit(page: Page): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  await expect(page.getByTestId('device-offer')).toHaveCount(0);
  await expect(page.getByTestId('device-start')).toHaveCount(0);
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          if (navigator.serviceWorker.controller === null) return false;
          for (const name of await caches.keys()) {
            if (!name.startsWith('rl-offline-')) continue;
            if ((await (await caches.open(name)).match('/')) !== undefined) return true;
          }
          return false;
        }),
      { timeout: 60_000 },
    )
    .toBe(true);
}

test('without a network: the hub, a match with bots, and going on after a reload', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await visit(page);
  await context.setOffline(true);
  await page.reload();
  await openPlay(page);
  await expect(page.getByTestId('device-offer')).toBeVisible();
  await expect(page.getByTestId('play-bots').getByTestId('device-note')).toContainText('Досвіду');
  await page.getByTestId('device-start').click();
  const board = page.locator('.screen.match');
  await expect(board).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('rl.deviceMatch')))
    .not.toBeNull();
  await page.reload();
  await page.getByTestId('device-saved').getByRole('button').click();
  await expect(board).toBeVisible();
  await page.getByTestId('role-pick').getByRole('button').first().click();
  // Giving up ends a match with nobody but bots: the results say what it did not give, and nothing is left to go on with.
  await confirmExit(page, 'Здатися');
  await expect(page.getByTestId('device-no-rewards')).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: 'test-results/offline-results.png' });
  expect(await page.evaluate(() => localStorage.getItem('rl.deviceMatch'))).toBeNull();
  expect(errors).toEqual([]);
});

test('without a network: a challenge', async ({ page, context }) => {
  await visit(page);
  await context.setOffline(true);
  await page.reload();
  await openPlay(page);
  await page.getByTestId('challenges-open').click();
  const sheet = page.getByTestId('challenge-sheet');
  await expect(sheet.getByTestId('device-note')).toBeVisible();
  await sheet.getByTestId('challenge-group').getByRole('button').click();
  await expect(page.locator('.screen.match')).toBeVisible();
});

test('without a network a link of the game opens too', async ({ page, context }) => {
  await visit(page);
  await context.setOffline(true);
  await page.goto('/league');
  await expect(page.getByTestId('hub-play').or(page.locator('.hub-side'))).toBeAttached();
});

test('the worker leaves the return of a sign-in alone', async ({ page }) => {
  await visit(page);
  const res = await page.goto('/api/auth/callback/google?code=1');
  expect(res?.fromServiceWorker()).toBe(false);
});
