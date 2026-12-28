/**
 * Postponed M C01 (scenario audit r5 group 1 M-1, spec §25 З570): a person kept neither colour nor flag from the
 * waiting room, since the turn order reshuffles the seats at the start. Whatever order the room draws, both people's
 * chips on both screens show the waiting room's colours.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

/** The colour number of the viewer's own row in the waiting room. */
const ownInRoom = (page: Page): Promise<string> =>
  page
    .locator('[data-testid=seat][aria-current] .rl2-portrait')
    .evaluate((e) => (e as HTMLElement).style.getPropertyValue('--pc'));

/** Flag colours of the chips in the match HUD, in seat order. */
const chips = (page: Page): Promise<(string | null)[]> =>
  page
    .locator('[data-testid=players] > li .rl-flagbadge path[fill]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('fill')));

test('people keep their waiting-room colours in the match', async ({ browser }) => {
  test.setTimeout(90_000);
  const [a, b] = [await browser.newContext(), await browser.newContext()];
  try {
    const [host, guest] = [await a.newPage(), await b.newPage()];
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
    await guest.goto(`/r/${code}`);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2, {
      timeout: 15_000,
    });
    await expect(guest.locator('[data-testid=seat][aria-current]')).toBeVisible();
    const [hostColour, guestColour] = [await ownInRoom(host), await ownInRoom(guest)];
    expect([hostColour, guestColour]).toEqual(['var(--player-1)', 'var(--player-2)']);
    await host.getByRole('button', { name: 'Старт' }).click();
    for (const page of [host, guest])
      await expect(page.getByTestId('match')).toHaveAttribute('data-seat', /\d/, {
        timeout: 20_000,
      });
    const seatOf = async (page: Page): Promise<number> =>
      Number(await page.getByTestId('match').getAttribute('data-seat'));
    const [hostSeat, guestSeat] = [await seatOf(host), await seatOf(guest)];
    for (const page of [host, guest]) {
      await expect.poll(async () => (await chips(page))[hostSeat]).toBe(hostColour);
      const seen = await chips(page);
      expect(seen[guestSeat]).toBe(guestColour);
      expect(new Set(seen).size, 'nobody shares a colour').toBe(seen.length);
    }
  } finally {
    await a.close();
    await b.close();
  }
});
