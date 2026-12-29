/**
 * Spec §25 З772 (issue 108, WCAG 2.3.1): «Почати з ботами» goes from the menu to the match through the board's loading
 * place. The waiting room, which used to blink for a few frames on the way, is never drawn.
 */
import { expect, test } from '@playwright/test';

test('a solo start never draws the waiting room', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  await context.addInitScript(() => {
    localStorage.setItem('rl.locale', 'uk');
    localStorage.setItem('rl.onboarded', '1');
    const seen = new Set<string>();
    Object.assign(window, { seenPlaces: seen });
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="room-settings"]')) seen.add('room');
      if (document.querySelector('[data-testid="loading-board"]')) seen.add('loading');
    }).observe(document, { childList: true, subtree: true });
  });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByTestId('hub-play').click();
  await page.getByRole('button', { name: 'Почати з ботами' }).click();
  await expect(page.locator('.role-card').first()).toBeVisible({ timeout: 30_000 });
  const seen = await page.evaluate(() => [
    ...(window as unknown as { seenPlaces: Set<string> }).seenPlaces,
  ]);
  expect(seen).toEqual(['loading']);
  await context.close();
});
