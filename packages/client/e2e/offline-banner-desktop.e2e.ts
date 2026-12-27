/**
 * Scenario audit r4 group 3 L-4: on the desktop page «Відновлюємо зв'язок…» lies over the top; it does not push the
 * match down (the bottom row went off the screen while offline).
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

/** The role pick can time out on a slow runner; the room then picks a role, which is fine here. */
async function pickRole(page: Page): Promise<void> {
  await page
    .locator('.role-card')
    .first()
    .click({ timeout: 15_000 })
    .catch(() => undefined);
}

test('offline on the desktop: the banner does not move the match', async ({ browser }) => {
  test.setTimeout(90_000);
  const hostContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const guestContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();
  try {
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
    const match = guest.getByTestId('match');
    await expect(match).toBeAttached({ timeout: 20_000 });
    await guest.waitForTimeout(1_000);
    const before = await match.boundingBox();
    await guestContext.setOffline(true);
    await expect(guest.getByText("Відновлюємо зв'язок…")).toBeVisible({ timeout: 15_000 });
    const after = await match.boundingBox();
    expect(after?.y).toBe(before?.y);
    await guestContext.setOffline(false);
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});
