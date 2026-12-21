/**
 * Island plan I-G3 (audit H3, D169 changed) under a finger: a tap on a cell smaller than a finger shows its card in the
 * card slot over the dock and, once the double-tap window is over, brings the camera in until the cell is at least
 * 44 px and stands above the card. Taps on the card reach the board under it, except its close button, which puts the
 * card away and takes the camera back to the whole board.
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

const cell = (page: Page, i: number): Promise<Point> => hook<Point>(page, `cellOnPage(${i})`);

/** The cell's centre once the camera, which eases on its own frames, has stopped moving it. */
async function settledCell(page: Page, i: number): Promise<Point> {
  let last = { x: NaN, y: NaN };
  await expect
    .poll(
      async () => {
        const p = await cell(page, i);
        const still = Math.abs(p.x - last.x) < 0.5 && Math.abs(p.y - last.y) < 0.5;
        last = p;
        return still;
      },
      { intervals: [150], timeout: 5_000 },
    )
    .toBe(true);
  return last;
}

test('phone: a tapped cell comes up above its card in the slot; the card lets taps through', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  // Own turn with a still board: bots' camera cues take the camera over by design.
  await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', {
    timeout: 20_000,
  });

  const before = await cell(page, 9);
  const next0 = await cell(page, 10);
  await page.touchscreen.tap(before.x, before.y);
  const card = page.getByTestId('cell-card');
  await expect(card).toBeVisible();
  expect(await hook(page, 'selectedCell()')).toBe(9);
  // The card is in the slot over the dock, not over the board's edge.
  await expect(page.locator('.card-slot [data-testid=cell-card]')).toHaveCount(1);

  // The camera waits out the double-tap window, then comes in.
  await expect.poll(() => hook<number>(page, 'zoom()')).toBeGreaterThan(1);
  const up = await settledCell(page, 9);
  const box = await card.boundingBox();
  expect(box).not.toBeNull();
  expect(up.y).toBeLessThan(box?.y ?? 0);
  // Bigger by the camera's zoom: the step to the next cell along the shore grew with it.
  const step = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
  expect(step(up, await cell(page, 10))).toBeGreaterThan(1.5 * step(before, next0));

  // The card's body lets a tap through to the board; its close button does not.
  const close = card.locator('..').getByRole('button', { name: 'Закрити' });
  const hit = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x ?? 0, y ?? 0)?.tagName ?? '',
    [(box?.x ?? 0) + 20, (box?.y ?? 0) + (box?.height ?? 0) / 2],
  );
  expect(hit).toBe('CANVAS');
  await close.tap();
  await expect(card).toHaveCount(0);
  await expect.poll(() => hook<number>(page, 'zoom()')).toBe(1);
  expect(await hook(page, 'selectedCell()')).toBeNull();
  await context.close();
});
