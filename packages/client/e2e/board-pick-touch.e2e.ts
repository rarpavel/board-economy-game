/**
 * Island plan I-G3 (audit H3, D169 changed) under a finger: a tap on a cell smaller than a finger shows its card in the
 * card slot over the dock and, once the double-tap window is over, brings the camera in until the cell is at least
 * 44 px and stands above the card. Taps on the card reach the board under it, except its close button, which puts the
 * card away and takes the camera back to the whole board.
 */
import { expect, test, type Page } from '@playwright/test';
import { cameraAtRest } from './camera.ts';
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

async function startMatch(page: Page): Promise<void> {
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
  // The island still moves up for «Кинути»: a cell read before that is not where the tap lands.
  await cameraAtRest(page);
}

test('phone: a tapped cell comes up above its card in the slot; the card takes its own taps', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await startMatch(page);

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

  // Re-audit r3 i2 M1: the card in the slot takes a tap on its body itself (a tap on its title used to pick the cell
  // hidden under it, a swipe on it dragged the island under the dock).
  const close = card.locator('..').getByRole('button', { name: 'Закрити' });
  const inCard = await page.evaluate(
    ([x, y]) =>
      document.elementFromPoint(x ?? 0, y ?? 0)?.closest('[data-testid=cell-card]') !== null,
    [(box?.x ?? 0) + 20, (box?.y ?? 0) + (box?.height ?? 0) / 2],
  );
  expect(inCard).toBe(true);
  await close.tap();
  await expect(card).toHaveCount(0);
  await expect.poll(() => hook<number>(page, 'zoom()')).toBe(1);
  expect(await hook(page, 'selectedCell()')).toBeNull();
  await context.close();
});

for (const scale of ['150', '200']) {
  test(`phone, text at ${scale} %: a cell of the bottom row comes up above its card too, the board sliding under the slot`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({
      viewport: { width: 360, height: 640 },
      hasTouch: true,
      isMobile: true,
    });
    // With «Розмір тексту» from 150 % (issue 107) the card is tall; at 200 % it drops the group pill to stay short.
    await context.addInitScript((v) => localStorage.setItem('rl.textScale', v), scale);
    const page = await context.newPage();
    await startMatch(page);
    // The lowest cell on the screen that a finger reaches (not behind the dock): the board's bottom row.
    let low = 0;
    let lowY = -Infinity;
    for (let i = 0; i < 32; i++) {
      const p = await cell(page, i);
      const onBoard = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x ?? 0, y ?? 0)?.tagName === 'CANVAS',
        [p.x, p.y],
      );
      if (onBoard && p.y > lowY) [low, lowY] = [i, p.y];
    }
    const at = await cell(page, low);
    await page.touchscreen.tap(at.x, at.y);
    const card = page.getByTestId('cell-card');
    await expect(card).toBeVisible();
    expect(await hook(page, 'selectedCell()')).toBe(low);
    await expect.poll(() => hook<number>(page, 'zoom()')).toBeGreaterThan(1);
    const up = await settledCell(page, low);
    const box = await card.boundingBox();
    expect(box).not.toBeNull();
    // Above the card; when other cards in the slot (a first-game hint) leave no room under the HUD, no lower than the
    // HUD's edge, which is as high as the camera can bring it.
    const hud = await page.locator('.match-hud').boundingBox();
    expect(up.y).toBeLessThan(Math.max(box?.y ?? 0, (hud?.y ?? 0) + (hud?.height ?? 0)));
    await context.close();
  });
}
