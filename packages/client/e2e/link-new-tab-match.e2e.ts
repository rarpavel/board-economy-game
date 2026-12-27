/**
 * Scenario audit r5 g1 M-2: a friend's link opened in a new tab while this browser plays a match in another tab. The
 * new tab does not join the friend's room behind the player's back: it says the match runs and offers the way back.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('a friend link in a new tab during a match says the match runs', async ({ browser }) => {
  test.setTimeout(90_000);
  const host = await (await browser.newContext()).newPage();
  const friend = await (
    await browser.newContext({ viewport: { width: 360, height: 640 } })
  ).newPage();
  const guestContext = await browser.newContext({ viewport: { width: 360, height: 640 } });
  const guest = await guestContext.newPage();
  try {
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    await expect(host.getByTestId('room-code')).toHaveText(/\S{6}/);
    const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
    await guest.goto(`/?room=${code}`);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.getByRole('button', { name: 'Старт' }).click();
    await expect(guest.getByTestId('match')).toHaveAttribute('data-seat', /^\d+$/, {
      timeout: 20_000,
    });

    // Another friend's room.
    await friend.goto('/');
    await openPlay(friend);
    await friend.getByRole('button', { name: 'Створити кімнату' }).click();
    await expect(friend.getByTestId('room-code')).toHaveText(/\S{6}/);
    const other = (await friend.getByTestId('room-code').textContent())?.trim() ?? '';

    const tab = await guestContext.newPage();
    await tab.goto(`/?room=${other}`);
    await expect(tab.getByText('Твоя партія ще йде. Посилання друга відкрий')).toBeVisible({
      timeout: 15_000,
    });
    await expect(tab.getByTestId('return-match')).toContainText('Твоя партія ще триває');
    // The friend's room did not get this player.
    await expect(friend.locator('[data-testid=seat][data-kind=member]')).toHaveCount(1);
    // The match tab keeps its seat.
    await expect(guest.getByTestId('match')).toHaveAttribute('data-seat', /^\d+$/);
  } finally {
    await host.context().close();
    await friend.context().close();
    await guestContext.close();
  }
});

test('a friend link in a new tab with no match elsewhere joins the room', async ({ browser }) => {
  test.setTimeout(60_000);
  const host = await (await browser.newContext()).newPage();
  const guest = await (await browser.newContext()).newPage();
  try {
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    await expect(host.getByTestId('room-code')).toHaveText(/\S{6}/);
    const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
    await guest.goto(`/?room=${code}`);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
  } finally {
    await host.context().close();
    await guest.context().close();
  }
});
