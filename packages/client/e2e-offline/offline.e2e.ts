/** Spec §25 З980: a player who has opened the game before opens it without a network. */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

/** The first visit: the worker is in charge and the copy of the game is whole (its page is written last). */
async function visit(page: Page): Promise<void> {
  await page.goto('/');
  await openPlay(page);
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

test('without a network the game opens, also by a link', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await visit(page);
  await context.setOffline(true);
  await page.reload();
  await openPlay(page);
  await page.goto('/league');
  await expect(page.getByTestId('hub-play').or(page.locator('.hub-side'))).toBeAttached();
  expect(errors).toEqual([]);
});

test('the worker leaves the return of a sign-in alone', async ({ page }) => {
  await visit(page);
  const res = await page.goto('/api/auth/callback/google?code=1');
  expect(res?.fromServiceWorker()).toBe(false);
});
