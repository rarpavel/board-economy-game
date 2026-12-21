/**
 * #67: a player who drops for 30 s is replaced by the substitute bot; the others get «Бот-підміна: {nick}» and the
 * seat badge; coming back returns the seat. (Real time: the 30 s of D161 are not shortened here.)
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

async function newPlayer(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

test('a dropped player gets the substitute after 30 s and the seat back on return', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const host = await newPlayer(browser);
  const guest = await newPlayer(browser);
  try {
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
    await guest.goto(`/?room=${code}`);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.getByRole('button', { name: 'Старт' }).click();
    // The match screen is a lazy chunk: on a busy machine the dev server may still be transforming it.
    await expect(guest.getByTestId('match')).toHaveAttribute('data-seat', /^\d+$/, {
      timeout: 20_000,
    });
    const seat = (await guest.getByTestId('match').getAttribute('data-seat')) ?? '';
    const guestRow = host.locator(`[data-testid=player][data-seat="${seat}"]`);
    await expect(guestRow).toHaveAttribute('data-control', 'human');
    await expect(guestRow).toHaveAttribute('data-connected', 'true');

    // The guest's tab leaves the game page (the seat token stays in this tab's sessionStorage).
    await guest.goto('about:blank');
    await expect(guestRow).toHaveAttribute('data-connected', 'false', { timeout: 15_000 });
    await expect(host.getByTestId('toast')).toHaveText(/^Бот-підміна: \d$/, { timeout: 45_000 });
    await expect(guestRow).toHaveAttribute('data-control', 'substitute');

    // Coming back with the stored seat returns it (spec 67 rule 4): no banner for the guest.
    await guest.goto('/');
    await expect(guest.getByTestId('match')).toHaveAttribute('data-seat', seat, {
      timeout: 20_000,
    });
    await expect(guestRow).toHaveAttribute('data-control', 'human');
    await expect(guestRow).toHaveAttribute('data-connected', 'true');
    await expect(guest.getByTestId('im-back')).toHaveCount(0);
  } finally {
    await host.context().close();
    await guest.context().close();
  }
});
