/**
 * Round 2 plan H14 (island audit 2 H3, L4): a tap in the middle of a tile picks that tile, even where a neighbour's
 * building or token is drawn over it. At a phone held sideways the cell step is 15–26 px and the houses of the next
 * cells covered the middles of 5 tiles of 32.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

interface Hooks {
  readonly cellOnPage: (c: number) => { x: number; y: number } | null;
  readonly cellAtPage: (x: number, y: number) => number | null;
  readonly buildingOnPage: (c: number) => { x: number; y: number } | null;
}

async function startMatch(page: Page): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  await expect(page.locator('[data-testid="board-slot"] canvas')).toBeVisible({ timeout: 20_000 });
}

/** Cells whose middle picks another cell. */
async function misses(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const hooks = (window as unknown as { __rollisleBoard?: Hooks }).__rollisleBoard;
    const out: number[] = [];
    for (let c = 0; c < 32; c++) {
      const p = hooks?.cellOnPage(c);
      if (!p || hooks?.cellAtPage(p.x, p.y) !== c) out.push(c);
    }
    return out;
  });
}

for (const [width, height] of [
  [844, 390],
  [390, 844],
] as const) {
  test(`${width}×${height}: the middle of every tile picks it`, async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    await startMatch(page);
    // The pack's buildings are what covered the middles: wait for them, then for a still board.
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const hooks = (window as unknown as { __rollisleBoard?: Hooks }).__rollisleBoard;
            return hooks?.buildingOnPage(1) != null;
          }),
        { timeout: 20_000 },
      )
      .toBe(true);
    await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', {
      timeout: 30_000,
    });
    expect(await misses(page)).toEqual([]);
    await context.close();
  });
}
