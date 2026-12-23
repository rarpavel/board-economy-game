/**
 * Network audit r2 N10: the host closes the tab in the waiting room and opens the game again in a new tab of the same
 * browser (same session, no seat in this tab). The hub shows «Повернутися в кімнату», and it takes back the same
 * room with the same code, still the host.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('a closed tab gets back to its waiting room from the hub', async ({ browser }) => {
  test.setTimeout(90_000);
  const hostContext = await browser.newContext();
  const host = await hostContext.newPage();
  const guest = await (await browser.newContext()).newPage();
  try {
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
    await guest.goto(`/?room=${code}`);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);

    // The tab closes; its sessionStorage (the seat token) goes with it, the session stays in localStorage.
    await host.close();

    const again = await hostContext.newPage();
    const card = again.getByTestId('return-match');
    // The hub asks once on load: a load before the room saw the old socket close finds the seat still in use.
    await expect(async () => {
      await again.goto('/');
      await expect(card).toContainText('Твоя кімната ще чекає', { timeout: 3_000 });
    }).toPass({ timeout: 20_000 });
    await card.getByRole('button', { name: 'Повернутися в кімнату' }).click();
    await expect(again.getByTestId('room-code')).toHaveText(code, { timeout: 20_000 });
    await expect(again.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await expect(again.getByRole('button', { name: 'Старт' })).toBeVisible();

    // A reload of the new tab stays in the room (the tab keeps the room now).
    await again.reload();
    await expect(again.getByTestId('room-code')).toHaveText(code, { timeout: 20_000 });
  } finally {
    await hostContext.close();
    await guest.context().close();
  }
});
