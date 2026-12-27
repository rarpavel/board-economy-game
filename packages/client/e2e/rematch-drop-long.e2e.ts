/**
 * Network audit r3 H2: one presses «Реванш» and loses the network long enough for the results room to drop them;
 * the other presses too. When the network is back the first lands in the rematch, where the seat waited.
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

test('voted, then offline for 20 s: back in the rematch when the network returns', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const host = await player(browser);
  const guestContext = await browser.newContext();
  const guest = { page: await guestContext.newPage(), close: () => guestContext.close() };
  try {
    await host.page.goto('/');
    await openPlay(host.page);
    await host.page.getByRole('button', { name: 'Місця −' }).click();
    await host.page.getByRole('button', { name: 'Місця −' }).click();
    await host.page.getByRole('button', { name: 'Створити кімнату' }).click();
    await expect(host.page.getByTestId('room-code')).toHaveText(/\S/);
    const code = (await host.page.getByTestId('room-code').textContent())?.trim() ?? '';
    await guest.page.goto(`/?room=${code}`);
    await expect(host.page.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.page.getByRole('button', { name: 'Старт' }).click();
    await Promise.all([pickRole(host.page), pickRole(guest.page)]);
    await expect(guest.page.getByTestId('match')).toBeAttached({ timeout: 20_000 });
    await confirmExit(guest.page, 'Здатися');
    await expect(host.page.getByTestId('results')).toBeVisible({ timeout: 20_000 });
    await expect(guest.page.getByTestId('results')).toBeVisible({ timeout: 20_000 });

    await guest.page.getByTestId('rematch').click();
    await expect(host.page.getByTestId('rematch-count')).toContainText('1 з 2 готові');
    await guestContext.setOffline(true);
    await host.page.getByTestId('rematch').click();
    await pickRole(host.page);
    await expect(host.page.getByTestId('results')).toHaveCount(0, { timeout: 20_000 });
    await guest.page.waitForTimeout(20_000);
    await guestContext.setOffline(false);

    await pickRole(guest.page);
    await expect(guest.page.getByTestId('results')).toHaveCount(0, { timeout: 40_000 });
    await expect(guest.page.getByTestId('match')).toBeAttached();
  } finally {
    await host.close();
    await guest.close();
  }
});
