/**
 * Island plan I-G4 (audit 2 H6): a picked cell and its card stay while the board plays, a tap on a cell picks it even
 * then, and a tap on water or the plaza still fast-forwards the motion.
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

test('a picked cell survives the motion, a tap on a cell picks during it, water or the plaza skips it', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click();

    const match = page.getByTestId('match');
    const roll = page.getByRole('button', { name: 'Кинути', exact: true });
    await expect(roll).toBeVisible({ timeout: 60_000 });
    await expect(match).toHaveAttribute('data-motion', 'idle', { timeout: 20_000 });

    const c20 = await hook<Point>(page, 'cellOnPage(20)');
    await page.mouse.click(c20.x, c20.y);
    expect(await hook(page, 'selectedCell()')).toBe(20);
    await expect(page.getByTestId('cell-card')).toBeVisible();

    await roll.click();
    await expect(match).toHaveAttribute('data-motion', 'busy');
    // The move plays and the cell stays picked, its card open.
    expect(await hook(page, 'selectedCell()')).toBe(20);
    await expect(page.getByTestId('cell-card')).toBeVisible();

    // A tap on another cell while the board plays picks it and does not skip.
    // The camera moves while the board plays and, zoomed in on cell 20, can leave a given cell off the canvas: then a
    // click at it lands on the water and skips (nightly 23.12). So the cell is one in view now, found and clicked in
    // one task, before the next frame moves the camera.
    const target = await page.evaluate(() => {
      const board = (
        window as unknown as {
          __rollisleBoard: {
            cellOnPage(c: number): Point | null;
            cellAtPage(x: number, y: number): number | null;
          };
        }
      ).__rollisleBoard;
      for (const c of [8, 7, 9, 6, 10, 4, 12, 3, 13, 1, 15, 17, 19, 21, 23, 25, 27, 29, 31]) {
        const p = board.cellOnPage(c);
        if (p === null || board.cellAtPage(p.x, p.y) !== c) continue;
        // The whole press, so the board's gesture handlers run during the motion as for a real click.
        const at = document.elementFromPoint(p.x, p.y);
        // A card or the HUD over the cell would take the press instead: try the next cell.
        if (at === null || at.closest('[data-testid=board-slot]') === null) continue;
        const init = { bubbles: true, clientX: p.x, clientY: p.y, button: 0 };
        const ptr = { ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true };
        at.dispatchEvent(new PointerEvent('pointerdown', ptr));
        at.dispatchEvent(new PointerEvent('pointerup', ptr));
        at.dispatchEvent(new MouseEvent('click', init));
        return c;
      }
      return null;
    });
    expect(target).not.toBeNull();
    const picked = await hook<number | null>(page, 'selectedCell()');
    expect(picked).toBe(target);
    expect(await match.getAttribute('data-motion')).toBe('busy');

    // Water or the plaza is no cell: a tap there fast-forwards to the final state.
    const box = await page.getByTestId('board-slot').boundingBox();
    if (box === null) throw new Error('no board slot');
    let empty: Point | null = null;
    for (let gy = 0.1; gy < 1 && empty === null; gy += 0.1) {
      for (let gx = 0.1; gx < 1 && empty === null; gx += 0.1) {
        const p = { x: box.x + box.width * gx, y: box.y + box.height * gy };
        if ((await hook<number | null>(page, `cellAtPage(${p.x}, ${p.y})`)) === null) empty = p;
      }
    }
    if (empty === null) throw new Error('no water or plaza on the board');
    const before = await hook<number | null>(page, 'selectedCell()');
    await page.mouse.click(empty.x, empty.y);
    // It picks nothing and keeps the picked cell; the board settles (the camera eases out after the skip).
    expect(await hook(page, 'selectedCell()')).toBe(before);
    await expect(match).toHaveAttribute('data-motion', 'idle', { timeout: 5_000 });
    expect(await hook(page, 'selectedCell()')).toBe(before);
  } finally {
    await context.close();
  }
});
