/**
 * Postponed Low E03 (island re-audit r6 i2 L2, spec §25 З415): on a board zoomed by hand, a tap on a cell near the top
 * brought its card into the slot over the dock, the strip over the card got shorter and the camera slid the board up
 * under the HUD: the picked cell went under the round's line or the zoom buttons (3 of 92 taps). The picked cell's
 * centre stays on the board once its card is up.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

type Point = { x: number; y: number };

function hook<T>(page: Page, call: string): Promise<T> {
  return page.evaluate(
    (c) =>
      new Function('h', `return h.${c}`)(
        (window as unknown as { __rollisleBoard: unknown }).__rollisleBoard,
      ) as T,
    call,
  );
}

/** What is on top at the cell's centre: the board's canvas, or the page element over it. */
async function overCell(page: Page, i: number): Promise<string> {
  const p = await hook<Point>(page, `cellOnPage(${i})`);
  return page.evaluate(({ x, y }) => {
    if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return 'off screen';
    const e = document.elementFromPoint(x, y);
    if (e === null) return 'nothing';
    if (e.tagName === 'CANVAS') return 'board';
    const host = e.closest('[class]');
    return `${e.tagName.toLowerCase()} in ${host === null ? '?' : String(host.className)}`;
  }, p);
}

async function startMatch(page: Page): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', {
    timeout: 20_000,
  });
}

async function still(page: Page): Promise<void> {
  await expect(page.getByTestId('match')).toHaveAttribute('data-camera', 'still', {
    timeout: 5_000,
  });
}

for (const viewport of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]) {
  test(`${viewport.width}×${viewport.height}: a picked cell near the top stays out from under the HUD on a zoomed board`, async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ viewport, hasTouch: true, isMobile: true });
    try {
      const page = await context.newPage();
      await startMatch(page);
      for (let k = 0; k < 3; k++) {
        await page.locator('[data-key=zoomIn]').click();
        await still(page);
      }
      // The cells on the board now, top first: those near the HUD are the ones a card slid under it.
      const shown: { i: number; y: number }[] = [];
      for (let i = 0; i < 32; i++) {
        if ((await overCell(page, i)) !== 'board') continue;
        shown.push({ i, y: (await hook<Point>(page, `cellOnPage(${i})`)).y });
      }
      shown.sort((a, b) => a.y - b.y);
      expect(shown.length, 'cells on the zoomed board').toBeGreaterThan(2);
      const under: string[] = [];
      for (const { i } of shown.slice(0, 6)) {
        const p = await hook<Point>(page, `cellOnPage(${i})`);
        await page.touchscreen.tap(p.x, p.y);
        await expect.poll(() => hook<number | null>(page, 'selectedCell()')).toBe(i);
        await page.waitForTimeout(400);
        await still(page);
        const at = await overCell(page, i);
        if (at !== 'board') under.push(`cell ${i} under ${at}`);
        await page.keyboard.press('Escape');
        await expect.poll(() => hook<number | null>(page, 'selectedCell()')).toBe(null);
        await still(page);
      }
      expect(under).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
