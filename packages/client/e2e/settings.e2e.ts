/** #68: room settings in the waiting room, seen by every member. */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

async function newPlayer(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

test('#68: the host changes room settings and a second browser sees them', async ({ browser }) => {
  const host = await newPlayer(browser);
  await host.goto('/');
  await openPlay(host);
  await host.getByRole('button', { name: 'Створити кімнату' }).click();
  const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
  // Alone in the room the host may switch timers off (Р6-К5).
  await expect(host.getByTestId('set-notimers')).toHaveCount(1);

  const guest = await newPlayer(browser);
  await guest.goto(`/?room=${code}`);
  await expect(guest.getByTestId('room-settings')).toBeVisible();
  await expect(host.getByTestId('set-notimers')).toHaveCount(0);
  // Re-audit u5 M1: the kit's Select (a combobox), not the browser's select.
  await expect(guest.getByTestId('set-limit').getByRole('combobox')).toHaveAttribute(
    'aria-disabled',
    'true',
  );

  await host.getByTestId('set-limit').getByRole('combobox').click();
  await host.getByRole('option', { name: '60 хв' }).click();
  // The checkbox is controlled by the lobby message, so click and wait for the echo
  // instead of check(), which expects a synchronous state change.
  // З465: the paces fold under «Додатково».
  await host.getByTestId('room-more').locator('summary').click();
  await host.getByTestId('set-calm').click();
  await expect(host.getByTestId('set-calm')).toBeChecked();
  await expect(guest.getByTestId('set-limit').getByRole('combobox')).toHaveText('60 хв');
  await expect(guest.getByTestId('set-calm')).toBeChecked();
  // D254: 60 min × 2.3 → about 140 min; menus clarity audit r1 H1: one length line, no clock minutes beside it.
  await expect(guest.getByTestId('tempo-desc')).toHaveText('Гра триватиме близько 140 хв');
});
