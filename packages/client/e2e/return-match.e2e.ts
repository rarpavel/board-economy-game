/**
 * Network audit r1 H3: a player closes the tab mid-match and opens the game again in a new tab of the same browser
 * (same session, no seat in this tab). The hub shows «Повернутися в партію», and it takes back the same seat.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('a closed tab gets back to its match from the hub', async ({ browser }) => {
  test.setTimeout(90_000);
  const host = await (await browser.newContext()).newPage();
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  try {
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
    await guest.goto(`/?room=${code}`);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.getByRole('button', { name: 'Старт' }).click();
    const match = guest.getByTestId('match');
    await expect(match).toHaveAttribute('data-seat', /^\d+$/, { timeout: 20_000 });
    const seat = (await match.getAttribute('data-seat')) ?? '';
    const guestRow = host.locator(`[data-testid=player][data-seat="${seat}"]`);

    // The tab closes; its sessionStorage (the seat token) goes with it, the session stays in localStorage.
    await guest.close();
    await expect(guestRow).toHaveAttribute('data-connected', 'false', { timeout: 15_000 });

    const again = await guestContext.newPage();
    await again.goto('/');
    const card = again.getByTestId('return-match');
    await expect(card).toContainText('Твоя партія ще триває', { timeout: 15_000 });
    await card.getByRole('button', { name: 'Повернутися в партію' }).click();
    await expect(again.getByTestId('match')).toHaveAttribute('data-seat', seat, {
      timeout: 20_000,
    });
    await expect(guestRow).toHaveAttribute('data-connected', 'true');

    // A reload of the new tab stays in the match (the tab keeps the match now).
    await again.reload();
    await expect(again.getByTestId('match')).toHaveAttribute('data-seat', seat, {
      timeout: 20_000,
    });
  } finally {
    await host.context().close();
    await guestContext.close();
  }
});
