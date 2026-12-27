/**
 * Issue 100 (spec §25 З491): from the first launch through the first match nothing reaches `/api/events`; back on the
 * hub «Не зараз» wipes what waited, and the next match sends nothing either. The server's analytics routes are mocked
 * (they need the DB).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';
import { confirmExit } from './matchMenu.ts';

test('no event in the first match, nor in the next one after «Не зараз»', async ({ browser }) => {
  test.setTimeout(150_000);
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 360, height: 640 },
  });
  try {
    const page = await context.newPage();
    const events: string[] = [];
    const counters: string[] = [];
    await page.route('**/api/events', async (route) => {
      events.push(route.request().postData() ?? '');
      await route.fulfill({ status: 204 });
    });
    await page.route('**/api/profile/analytics-consent', (route) =>
      route.fulfill({ json: { consent: false } }),
    );
    await page.route('**/api/counters/*', async (route) => {
      counters.push(new URL(route.request().url()).pathname);
      await route.fulfill({ status: 204 });
    });
    const waiting = (): Promise<string | null> =>
      page.evaluate(() => localStorage.getItem('rl.analytics.buffer'));

    await page.goto('/');
    await page.getByRole('button', { name: 'Українська' }).click();
    await page.getByTestId('birth-month').selectOption('3');
    await page.getByTestId('birth-year').selectOption('2000');
    await page.getByRole('button', { name: 'Далі' }).click();
    await expect(page.getByRole('heading', { name: 'Як тебе звати в грі?' })).toBeVisible();
    await page.getByRole('button', { name: 'Далі' }).click();
    await page.getByRole('button', { name: 'Так, почати навчальну партію' }).click();
    const goal = page.getByTestId('goal-card');
    await expect(goal).toBeVisible({ timeout: 60_000 });
    await goal.getByRole('button', { name: 'Кинути' }).click();
    await expect(goal).toHaveCount(0);
    // The events of the match are there, on the device only.
    expect(await waiting()).toContain('rules_card_view');
    expect(events).toEqual([]);

    await confirmExit(page, 'Вийти');
    await page.getByTestId('consent-card').getByRole('button', { name: 'Не зараз' }).click();
    await expect(page.getByTestId('consent-card')).toHaveCount(0);
    expect(await waiting()).toBeNull();

    await openPlay(page);
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click();
    await expect(page.locator('.role-card')).toHaveCount(0);
    await expect(page.getByTestId('match')).toHaveCount(1);
    // Hiding the page sends whatever waits: there is nothing.
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    expect(await waiting()).toBeNull();
    expect(events).toEqual([]);
    expect(counters).toEqual(['/api/counters/consent-later']);
  } finally {
    await context.close();
  }
});
