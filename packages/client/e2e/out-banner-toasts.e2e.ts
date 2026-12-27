/**
 * Postponed Low B19 (scenario audit r5 group 2 L-12, spec §25 З483): on a phone held upright «Ти поза грою» stays under
 * the HUD for the rest of the match, where the toasts started too and covered it. The toast stack now starts under it.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';
import { confirmExit } from './matchMenu.ts';

async function player(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  return { page: await context.newPage(), close: () => context.close() };
}

async function pickRole(page: Page): Promise<void> {
  await page
    .locator('.role-card')
    .first()
    .click({ timeout: 15_000 })
    .catch(() => undefined);
}

test('360×640: the toasts start under «Ти поза грою»', async ({ browser }) => {
  test.setTimeout(120_000);
  const host = await player(browser);
  const guest = await player(browser);
  try {
    await host.page.goto('/');
    await openPlay(host.page);
    await host.page.getByRole('button', { name: 'Місця −' }).click({ timeout: 10_000 });
    await host.page.getByRole('button', { name: 'Створити кімнату' }).click({ timeout: 10_000 });
    await expect(host.page.getByTestId('room-code')).toHaveText(/\S/);
    const code = (await host.page.getByTestId('room-code').textContent())?.trim() ?? '';
    await guest.page.goto(`/?room=${code}`);
    await expect(host.page.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.page.getByRole('button', { name: 'Старт' }).click({ timeout: 10_000 });
    await Promise.all([pickRole(host.page), pickRole(guest.page)]);

    await expect(guest.page.getByTestId('match')).toBeAttached({ timeout: 20_000 });
    await confirmExit(guest.page, 'Здатися');
    const banner = guest.page.getByTestId('out-banner');
    await expect(banner).toContainText('Ти поза грою', { timeout: 20_000 });
    const bottom = await banner.evaluate((b) => b.getBoundingClientRect().bottom);
    await expect
      .poll(
        () =>
          guest.page.evaluate(() =>
            parseFloat(
              getComputedStyle(document.documentElement).getPropertyValue('--rl-toast-top'),
            ),
          ),
        { timeout: 10_000 },
      )
      .toBeGreaterThanOrEqual(bottom);
  } finally {
    await host.close();
    await guest.close();
  }
});
