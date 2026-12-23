/**
 * Scenario audit r1 group 4 M7 and L1: the waiting room names the board of the match before the start, and a guest's
 * lone «Вийти» stays at the end of the room instead of floating over the rule cards' «Далі».
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('the room names its board; a guest’s «Вийти» does not float', async ({ browser }) => {
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const host = await hostContext.newPage();
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    await expect(host.getByTestId('room-field')).toHaveText('Поле: Україна');
    const code = ((await host.getByTestId('room-code').textContent()) ?? '').trim();

    const guest = await guestContext.newPage();
    await guest.goto(`/r/${code}`);
    await expect(guest.getByTestId('room-field')).toHaveText('Поле: Україна');
    const bar = guest.locator('.room-actions');
    await expect(bar).toHaveCSS('position', 'static');
    // The host's bar with «Старт» still stays at hand.
    await expect(host.locator('.room-actions')).toHaveCSS('position', 'sticky');
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});
