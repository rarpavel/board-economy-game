/** Spec §25 З1000: several people round one device without a network: the names, passing it on, and going on later. */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

test('two people without a network: each picks a role, and the match goes on after a reload', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await openPlay(page);
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          if (navigator.serviceWorker.controller === null) return false;
          for (const name of await caches.keys())
            if (
              name.startsWith('rl-offline-') &&
              (await (await caches.open(name)).match('/')) !== undefined
            )
              return true;
          return false;
        }),
      { timeout: 60_000 },
    )
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await openPlay(page);
  await page.getByTestId('together-open').click();
  await page.getByTestId('together-name').nth(0).fill('Оля');
  await page.getByTestId('together-name').nth(1).fill('Ігор');
  await expect(page.getByTestId('together-sheet').getByTestId('device-note')).toBeVisible();
  await page.getByTestId('together-start').click();
  const pass = page.getByTestId('pass-card');
  const held: string[] = [];
  for (let i = 0; i < 2; i++) {
    await expect(pass).toBeVisible();
    await expect(page.locator('.role-card')).toHaveCount(0);
    held.push((await pass.locator('h2, h3, .title').first().textContent()) ?? '');
    // The card guards against a stray tap for a moment.
    await page.waitForTimeout(600);
    await page.getByTestId('pass-take').click();
    await page.locator('.role-card').first().click();
  }
  expect(new Set(held).size).toBe(2);
  // The one who picked last may be the first to move: then the device stays with them.
  await expect(pass.or(page.getByRole('button', { name: 'Кинути', exact: true }))).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('device-saved')).toContainText('Оля, Ігор');
  await page.getByTestId('device-saved').getByRole('button').click();
  await expect(pass).toBeVisible();
  expect(errors).toEqual([]);
});
