/**
 * Scenario audit r1 group 2 C1: three people finish a match; two press «Реванш» at once, the third reads the results
 * and presses 25 s after the first (the old 20 s window left them out and gave the seat to a bot). The count names who
 * it waits for, and all three land in the same new match with no bot.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';
import { confirmExit } from './matchMenu.ts';

async function player(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext();
  return { page: await context.newPage(), close: () => context.close() };
}

async function pickRole(page: Page): Promise<void> {
  await page
    .locator('.role-card')
    .first()
    .click({ timeout: 15_000 })
    .catch(() => undefined);
}

const matchOf = (page: Page): Promise<string | null> =>
  page.evaluate(
    () =>
      (JSON.parse(sessionStorage.getItem('rollisle.seat') ?? 'null') as { matchId?: string } | null)
        ?.matchId ?? null,
  );

test('a third person who presses «Реванш» 25 s after the first still joins the others', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const host = await player(browser);
  const second = await player(browser);
  const late = await player(browser);
  const all = [host, second, late];
  try {
    await host.page.goto('/');
    await openPlay(host.page);
    await host.page.getByRole('button', { name: 'Місця −' }).click();
    await host.page.getByRole('button', { name: 'Створити кімнату' }).click();
    await expect(host.page.getByTestId('room-code')).toHaveText(/\S/);
    const code = (await host.page.getByTestId('room-code').textContent())?.trim() ?? '';
    await expect(host.page.getByTestId('seat')).toHaveCount(3);
    await second.page.goto(`/?room=${code}`);
    await late.page.goto(`/?room=${code}`);
    await expect(host.page.locator('[data-testid=seat][data-kind=member]')).toHaveCount(3);
    await host.page.getByRole('button', { name: 'Старт' }).click();
    await Promise.all(all.map((p) => pickRole(p.page)));

    // Two surrenders end a match of three.
    for (const p of [second, late]) {
      await expect(p.page.getByTestId('match')).toBeAttached({ timeout: 20_000 });
      await confirmExit(p.page, 'Здатися');
    }
    for (const p of all)
      await expect(p.page.getByTestId('results')).toBeVisible({ timeout: 30_000 });
    const oldMatch = await matchOf(host.page);

    await host.page.getByTestId('rematch').click();
    await second.page.getByTestId('rematch').click();
    const waiting = host.page.getByTestId('rematch-waiting');
    await expect(host.page.getByTestId('rematch-count')).toContainText('2 з 3 готові');
    await expect(waiting).toContainText('Чекаємо:');

    // The third one reads the results for 25 s: still in time.
    await late.page.waitForTimeout(25_000);
    await expect(late.page.getByTestId('rematch-missed')).toHaveCount(0);
    await late.page.getByTestId('rematch').click();

    for (const p of all) {
      await pickRole(p.page);
      await expect(p.page.getByTestId('results')).toHaveCount(0, { timeout: 20_000 });
      await expect(p.page.getByTestId('match')).toBeAttached();
    }
    const newMatch = await matchOf(host.page);
    expect(newMatch).not.toBeNull();
    expect(newMatch).not.toBe(oldMatch);
    for (const p of [second, late]) expect(await matchOf(p.page)).toBe(newMatch);
    await expect(host.page.getByTestId('players').getByTestId('player')).toHaveCount(3);
    await expect(host.page.getByTestId('players').getByText(/^Бот/)).toHaveCount(0);
  } finally {
    for (const p of all) await p.close();
  }
});
