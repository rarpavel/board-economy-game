/**
 * Network audit r5 H1 (spec §25 З345): one votes for the rematch and goes offline for longer than the room's
 * reconnect window (20 s); the other agrees while the first is still away. The rematch starts at once with the first
 * one's seat in it, and back online the first one lands in that rematch, not on a results screen without it.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';
import { confirmExit } from './matchMenu.ts';

async function player(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext();
  return { page: await context.newPage(), close: () => context.close() };
}

/** The role pick can time out on a slow runner; the room then picks a role, which is fine here. */
async function pickRole(page: Page): Promise<void> {
  await page
    .locator('.role-card')
    .first()
    .click({ timeout: 15_000 })
    .catch(() => undefined);
}

/** A two-person room played to the results: the guest surrenders. */
async function toResults(host: Page, guest: Page): Promise<void> {
  await host.goto('/');
  await openPlay(host);
  await host.getByRole('button', { name: 'Місця −' }).click();
  await host.getByRole('button', { name: 'Місця −' }).click();
  await host.getByRole('button', { name: 'Створити кімнату' }).click();
  await expect(host.getByTestId('room-code')).toHaveText(/\S/);
  const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
  await guest.goto(`/?room=${code}`);
  await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
  await host.getByRole('button', { name: 'Старт' }).click();
  await Promise.all([pickRole(host), pickRole(guest)]);
  await expect(guest.getByTestId('match')).toBeAttached({ timeout: 20_000 });
  await confirmExit(guest, 'Здатися');
  await expect(host.getByTestId('results')).toBeVisible({ timeout: 20_000 });
  await expect(guest.getByTestId('results')).toBeVisible({ timeout: 20_000 });
}

test('voted, offline for 24 s, the other agrees meanwhile: both in the same rematch', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const host = await player(browser);
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  try {
    await toResults(host.page, guest);
    await guest.getByTestId('rematch').click();
    await expect(host.page.getByTestId('rematch-count')).toContainText('1 з 2 готові');
    await guestContext.setOffline(true);
    await guest.waitForTimeout(24_000);
    await expect(host.page.getByTestId('rematch-count')).toContainText('1 з 2 готові');
    await host.page.getByTestId('rematch').click();
    await pickRole(host.page);
    await expect(host.page.getByTestId('results')).toHaveCount(0, { timeout: 30_000 });
    await expect(host.page.getByTestId('match')).toBeAttached();
    await guestContext.setOffline(false);
    await pickRole(guest);
    await expect(guest.getByTestId('results')).toHaveCount(0, { timeout: 30_000 });
    await expect(guest.getByTestId('match')).toBeAttached();
  } finally {
    await host.close();
    await guestContext.close();
  }
});
