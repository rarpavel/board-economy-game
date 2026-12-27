/**
 * Clarity audit r4 L7 (spec §25 З430): in English on a 360×640 phone the match menu's «Surrender» and «Leave» sat below
 * the fold and needed a scroll. They now stay at the sheet's bottom edge while the rest scrolls under them.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

test('EN 360×640: «Surrender» and «Leave» are in view as the menu opens', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    locale: 'en-US',
  });
  try {
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem('rl.locale', 'en'));
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Seats −' }).click();
    await page.getByRole('button', { name: 'Seats −' }).click();
    await page.getByRole('button', { name: 'Create a room' }).click();
    await page.getByRole('button', { name: 'Start' }).click();
    await page.locator('.role-card').first().click({ timeout: 20_000 });
    await page.getByTestId('menu-open').click();
    const menu = page.getByTestId('match-menu');
    await menu.evaluate((el) =>
      Promise.all(
        el.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined)),
      ),
    );
    for (const name of ['Surrender', 'Leave']) {
      const button = menu.getByRole('button', { name, exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
    }
    await page.screenshot({ path: test.info().outputPath('menu-en-360.png') });
  } finally {
    await context.close();
  }
});
