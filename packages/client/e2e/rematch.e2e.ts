/**
 * #93 decision 4: two people finish a match (one surrenders, which ends a match of two), both press «Реванш» on the
 * results screen, see the count, and land in the same new match.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

async function player(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext();
  return { page: await context.newPage(), close: () => context.close() };
}

/** The role pick can time out on a slow runner; the room then picks a role, which is fine here. */
async function pickRole(page: Page): Promise<void> {
  await page
    .locator('.role-card')
    .first()
    .click({ timeout: 15_000 })
    .catch(() => undefined);
}

test('two players press «Реванш» and land in the same new match', async ({ browser }) => {
  test.setTimeout(120_000);
  const host = await player(browser);
  const guest = await player(browser);
  const errors: string[] = [];
  host.page.on('pageerror', (e) => errors.push(e.message));
  guest.page.on('pageerror', (e) => errors.push(e.message));
  try {
    await host.page.goto('/');
    await openPlay(host.page);
    await host.page.getByRole('button', { name: 'Місця −' }).click();
    await host.page.getByRole('button', { name: 'Місця −' }).click();
    await host.page.getByRole('button', { name: 'Створити кімнату' }).click();
    await expect(host.page.getByTestId('room-code')).toHaveText(/\S/);
    const code = (await host.page.getByTestId('room-code').textContent())?.trim() ?? '';
    await expect(host.page.getByTestId('seat')).toHaveCount(2);
    await guest.page.goto(`/?room=${code}`);
    await expect(host.page.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.page.getByRole('button', { name: 'Старт' }).click();
    await Promise.all([pickRole(host.page), pickRole(guest.page)]);

    // Surrender ends a match of two at once.
    await expect(guest.page.getByTestId('match')).toBeAttached({ timeout: 20_000 });
    await guest.page.getByRole('button', { name: 'Здатися', exact: true }).click();
    await guest.page.locator('.consequence').getByRole('button', { name: 'Здатися' }).click();
    await expect(host.page.getByTestId('results')).toBeVisible({ timeout: 20_000 });
    await expect(guest.page.getByTestId('results')).toBeVisible({ timeout: 20_000 });
    const matchOf = (page: Page): Promise<string | null> =>
      page.evaluate(
        () =>
          (
            JSON.parse(sessionStorage.getItem('rollisle.seat') ?? 'null') as {
              matchId?: string;
            } | null
          )?.matchId ?? null,
      );
    const oldMatch = await matchOf(host.page);

    await host.page.getByTestId('rematch').click();
    await expect(guest.page.getByTestId('rematch-count')).toContainText('1 з 2 готові · 0:');
    await guest.page.getByTestId('rematch').click();

    // Both land in the new match: a fresh board from its first state, no results screen.
    for (const page of [host.page, guest.page]) {
      await pickRole(page);
      await expect(page.getByTestId('results')).toHaveCount(0, { timeout: 20_000 });
      await expect(page.getByTestId('match')).toBeAttached();
    }
    await expect(host.page.getByTestId('players').getByTestId('player')).toHaveCount(2);
    const newMatch = await matchOf(host.page);
    expect(oldMatch).not.toBeNull();
    expect(newMatch).not.toBeNull();
    expect(newMatch).not.toBe(oldMatch);
    expect(await matchOf(guest.page)).toBe(newMatch);
    // The new match survives a reload: the seat is kept by session (#69).
    await guest.page.reload();
    await expect(guest.page.getByTestId('match')).toBeAttached({ timeout: 20_000 });
    expect(errors).toEqual([]);
  } finally {
    await host.close();
    await guest.close();
  }
});

test('C14: the other person surrenders early, «Грати далі» closes the card', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const host = await player(browser);
  const guest = await player(browser);
  try {
    await host.page.goto('/');
    await openPlay(host.page);
    await host.page.getByRole('button', { name: 'Місця −' }).click();
    await host.page.getByRole('button', { name: 'Створити кімнату' }).click();
    await expect(host.page.getByTestId('room-code')).toHaveText(/\S/);
    const code = (await host.page.getByTestId('room-code').textContent())?.trim() ?? '';
    await guest.page.goto(`/?room=${code}`);
    await expect(host.page.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.page.getByRole('button', { name: 'Старт' }).click();
    await Promise.all([pickRole(host.page), pickRole(guest.page)]);

    // Two people and a bot: the match goes on after a surrender, and the one left is told why it still counts.
    await expect(guest.page.getByTestId('match')).toBeAttached({ timeout: 20_000 });
    await guest.page.getByRole('button', { name: 'Здатися', exact: true }).click();
    await guest.page.locator('.consequence').getByRole('button', { name: 'Здатися' }).click();
    const card = host.page.getByTestId('play-on');
    await expect(card).toContainText('Суперник вийшов', { timeout: 20_000 });
    await card.getByRole('button', { name: 'Грати далі' }).click();
    await expect(card).toHaveCount(0);
    await expect(host.page.getByTestId('results')).toHaveCount(0);
  } finally {
    await host.close();
    await guest.close();
  }
});
