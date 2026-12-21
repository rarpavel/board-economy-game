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
  await expect(guest.getByTestId('set-limit')).toBeDisabled();

  await host.getByTestId('set-limit').selectOption('60');
  // The checkbox is controlled by the lobby message, so click and wait for the echo
  // instead of check(), which expects a synchronous state change.
  await host.getByTestId('set-calm').click();
  await expect(host.getByTestId('set-calm')).toBeChecked();
  await expect(guest.getByTestId('set-limit')).toHaveValue('60');
  await expect(guest.getByTestId('set-calm')).toBeChecked();
  // D254: 60 min × 2.3 → about 140 min.
  await expect(guest.getByTestId('tempo-desc')).toHaveText(
    '60 хв за годинником · близько 140 хв гри',
  );
});
