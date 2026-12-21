/**
 * The island board (artboards B01, M15): a tap on a cell picks it and shows its card with the skin's name. On a phone,
 * where a cell is smaller than a finger, the camera comes to it instead of a magnifier (island plan I-G3, D169
 * changed): the cell grows and stands above its card, which is in the card slot over the dock, and goes back to the
 * whole board when the card is put away (its close button, or the cell again). A wide screen keeps the whole board.
 * A second tap on the cell or Esc puts the card away.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

interface Hooks {
  cellOnPage: (cell: number) => { x: number; y: number } | null;
  zoom: () => number;
  selectedCell: () => number | null;
}
const hooks = (page: Page, call: string): Promise<unknown> =>
  page.evaluate(
    (c) =>
      (new Function('h', `return h.${c}`) as (h: Hooks) => unknown)(
        (window as unknown as { __rollisleBoard: Hooks }).__rollisleBoard,
      ),
    call,
  );

/** The cell's centre once the camera, which eases on its own frames, has stopped moving it. */
async function settledCell(page: Page, cell: number): Promise<{ x: number; y: number }> {
  let last = { x: NaN, y: NaN };
  await expect
    .poll(
      async () => {
        const p = (await hooks(page, `cellOnPage(${cell})`)) as { x: number; y: number };
        const still = Math.abs(p.x - last.x) < 0.5 && Math.abs(p.y - last.y) < 0.5;
        last = p;
        return still;
      },
      { intervals: [150], timeout: 5_000 },
    )
    .toBe(true);
  return last;
}

async function startMatch(page: Page): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
}

for (const [width, height, phone] of [
  [360, 640, true],
  [1280, 800, false],
] as const) {
  test(`${width}×${height}: a tap on cell 9 shows its card${phone ? ' and brings the camera to it' : ''}`, async ({
    browser,
  }) => {
    test.setTimeout(60_000);
    const context = await browser.newContext({ viewport: { width, height } });
    try {
      const page = await context.newPage();
      await startMatch(page);
      const card = page.getByTestId('cell-card');
      await expect(card).toHaveCount(0);
      // The pack's names arrive with the skin: the card of cell 9 carries «Під брамою» (texts-v1 §5.2).
      const at = (await hooks(page, 'cellOnPage(9)')) as { x: number; y: number };
      await page.mouse.click(at.x, at.y);
      await expect(card).toBeVisible();
      await expect(card.getByRole('heading')).toContainText('Під брамою');
      await expect(card).toContainText('№ 9');
      expect(await hooks(page, 'selectedCell()')).toBe(9);
      const near = await settledCell(page, 9);
      if (phone) {
        // The camera came in, and the cell stands above its card.
        expect(await hooks(page, 'zoom()')).toBeGreaterThan(1);
        const box = await card.boundingBox();
        expect(box).not.toBeNull();
        expect(near.y).toBeLessThan(box?.y ?? 0);
        // The close button puts the card away, and the camera goes back to the whole board.
        await card.locator('..').getByRole('button', { name: 'Закрити' }).click();
        await expect(card).toHaveCount(0);
        await expect.poll(() => hooks(page, 'zoom()')).toBe(1);
        await settledCell(page, 9);
        // Picked again, the cell comes up again; a tap on it, now above its card, puts the card away too.
        const again = (await hooks(page, 'cellOnPage(9)')) as { x: number; y: number };
        await page.mouse.click(again.x, again.y);
        await expect(card).toBeVisible();
        const up = await settledCell(page, 9);
        await page.mouse.click(up.x, up.y);
        await expect(card).toHaveCount(0);
        await expect.poll(() => hooks(page, 'zoom()')).toBe(1);
        await settledCell(page, 9);
      } else {
        // A wide screen's cells are big enough: the board stays whole and still.
        expect(await hooks(page, 'zoom()')).toBe(1);
        expect(Math.hypot(near.x - at.x, near.y - at.y)).toBeLessThan(1);
        // The same cell again puts the card away.
        await page.mouse.click(at.x, at.y);
        await expect(card).toHaveCount(0);
      }

      // Another cell, then Esc.
      const other = await settledCell(page, 16);
      await page.mouse.click(other.x, other.y);
      await expect(card.getByRole('heading')).toContainText('Ярмарок');
      await page.keyboard.press('Escape');
      await expect(card).toHaveCount(0);
      expect(await hooks(page, 'selectedCell()')).toBeNull();
      if (phone) await expect.poll(() => hooks(page, 'zoom()')).toBe(1);
    } finally {
      await context.close();
    }
  });
}
