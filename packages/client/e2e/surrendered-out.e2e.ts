/**
 * Scenario audit r1 group 2 H5: after «Здатися» the match goes on for the others; the one who surrendered is told
 * they are out and may watch or leave, and «Вийти» no longer warns as if they still played.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';
import { confirmExit } from './matchMenu.ts';

async function player(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext();
  return { page: await context.newPage(), close: () => context.close() };
}

async function pickRole(page: Page): Promise<void> {
  await page
    .locator('.role-card')
    .first()
    .click({ timeout: 15_000 })
    .catch(() => undefined);
}

test('the one who surrendered sees «Ти поза грою» and can go to the hub', async ({ browser }) => {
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

    // Two people and a bot: the match goes on after the guest surrenders.
    await expect(guest.page.getByTestId('match')).toBeAttached({ timeout: 20_000 });
    await confirmExit(guest.page, 'Здатися');
    const banner = guest.page.getByTestId('out-banner');
    await expect(banner).toContainText('Ти поза грою', { timeout: 20_000 });
    await expect(guest.page.getByTestId('results')).toHaveCount(0);

    await guest.page.getByTestId('menu-open').click({ timeout: 10_000 });
    await guest.page
      .getByTestId('match-menu')
      .getByRole('button', { name: 'Вийти', exact: true })
      .click({ timeout: 10_000 });
    await expect(guest.page.getByTestId('match-confirm')).toContainText('Ти вже поза грою');
    await guest.page.getByTestId('match-confirm-cancel').click({ timeout: 10_000 });
    await guest.page.keyboard.press('Escape');
    await expect(guest.page.getByTestId('match-menu')).toBeHidden();

    await banner.getByTestId('out-leave').click({ timeout: 10_000 });
    await expect(guest.page.getByTestId('match')).toHaveCount(0, { timeout: 20_000 });
    await expect(host.page.getByTestId('out-banner')).toHaveCount(0);
  } finally {
    await host.close();
    await guest.close();
  }
});
