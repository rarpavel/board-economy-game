/** #56: the match clock runs from the room's timers; the results table is covered by unit tests and the #57 smoke. */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('the match clock shows elapsed time of the limit', async ({ browser }) => {
  const errors: string[] = [];
  const page = await (await browser.newContext()).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  const clock = page.getByTestId('clock');
  // UI redesign M4c: «Раунд N ▬ m:ss» on screen on every layout; the full line is there for the screen reader.
  await expect(clock).toContainText(/Раунд 1/, { timeout: 20_000 });
  await expect(clock.locator('.visually-hidden').last()).toHaveText(/^Годинник \d+:\d\d з \d+:00$/);
  await expect(page.getByTestId('last-round')).toHaveCount(0);
  await expect(page.getByTestId('results')).toHaveCount(0);
  expect(errors).toEqual([]);
});
