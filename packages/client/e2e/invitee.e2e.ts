/**
 * #99 decision 3 (D129, D186): a fresh device opens `/r/CODE`: language preselected from the browser, age, nick, then
 * the waiting room of that code, with no solo fork. The address bar drops the invite, so a reload does not join again.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('an invite link onboards a new device straight into its waiting room', async ({ browser }) => {
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    locale: 'en-GB',
    viewport: { width: 360, height: 640 },
  });
  try {
    const host = await hostContext.newPage();
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
    expect(code).toMatch(/^[A-Z0-9]{6}$/);

    const guest = await guestContext.newPage();
    await guest.goto(`/r/${code}`);
    await expect(guest.getByRole('button', { name: 'English' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await guest.getByRole('button', { name: 'English' }).click();
    await guest.getByTestId('birth-month').selectOption('3');
    await guest.getByTestId('birth-year').selectOption('2000');
    await guest.getByRole('button', { name: 'Next' }).click();
    await expect(guest.getByRole('heading', { name: 'What should we call you?' })).toBeVisible();
    await guest.getByRole('button', { name: 'Next' }).click();

    await expect(guest.getByTestId('room-code')).toHaveText(code, { timeout: 15_000 });
    await expect(guest.getByTestId('onb-fork')).toHaveCount(0);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    expect(new URL(guest.url()).pathname).toBe('/');
  } finally {
    await guestContext.close();
    await hostContext.close();
  }
});
