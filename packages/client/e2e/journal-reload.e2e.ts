/**
 * Scenario audit r2 group 3 M-1 (E1): after a reload the journal was often empty: a live event played while the skin
 * loaded counted the room's `history` as already shown. Here the skin of the reloaded tab comes 6 s late while the
 * room plays on; an earlier roll must be in the journal once.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

async function openJournal(page: Page): Promise<void> {
  if ((await page.getByTestId('journal').count()) === 0)
    await page.getByTestId('dock-journal').click({ timeout: 1_000 });
}

test('a reload with a slow skin keeps the journal', async ({ browser }) => {
  test.setTimeout(180_000);
  const host = await (await browser.newContext()).newPage();
  const guest = await (await browser.newContext()).newPage();
  try {
    await host.goto('/');
    await openPlay(host);
    await host.getByRole('button', { name: 'Місця −' }).click();
    await host.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = (await host.getByTestId('room-code').textContent())?.trim() ?? '';
    await guest.goto(`/?room=${code}`);
    await expect(host.locator('[data-testid=seat][data-kind=member]')).toHaveCount(2);
    await host.getByRole('button', { name: 'Старт' }).click();
    for (const p of [host, guest]) await p.locator('.role-card').first().click({ timeout: 30_000 });
    await expect(guest.getByTestId('match')).toHaveAttribute('data-seat', /^\d+$/, {
      timeout: 30_000,
    });

    // Each person rolls when it is their turn, so a roll is in the guest's journal soon.
    const rollWhenAsked = async (p: Page): Promise<void> => {
      const roll = p.getByRole('button', { name: 'Кинути', exact: true });
      if (await roll.isVisible()) await roll.click({ timeout: 1_000 }).catch(() => undefined);
    };
    let line = '';
    await expect(async () => {
      await rollWhenAsked(host);
      await rollWhenAsked(guest);
      await openJournal(guest);
      const lines = guest
        .getByTestId('journal')
        .locator('li')
        .filter({ hasText: /: \d і \d, клітинка: / });
      expect(await lines.count({ timeout: 1_000 })).toBeGreaterThanOrEqual(1);
      line = (await lines.last().textContent({ timeout: 1_000 })) ?? '';
      expect(line).not.toBe('');
    }).toPass({ timeout: 120_000 });

    // The reloaded tab gets its skin 6 s late; meanwhile the room goes on (the bot and the timers play).
    await guest.route('**/skins/**/manifest.json', async (route) => {
      await new Promise((r) => setTimeout(r, 6_000));
      await route.continue();
    });
    await guest.reload();
    // A live event reaches the reloaded tab before its skin: the host rolls if it is its turn.
    for (let i = 0; i < 10; i++) {
      await rollWhenAsked(host);
      await host.waitForTimeout(500);
    }
    await expect(guest.getByTestId('match')).toHaveAttribute('data-seat', /^\d+$/, {
      timeout: 30_000,
    });
    await expect(async () => {
      await openJournal(guest);
      await expect(
        guest.getByTestId('journal').locator('li').filter({ hasText: line }),
      ).toHaveCount(1, { timeout: 1_000 });
    }).toPass({ timeout: 40_000 });
  } finally {
    await host.context().close();
    await guest.context().close();
  }
});
