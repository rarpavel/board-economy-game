/**
 * Island plan I-G1 (audit C1, H4): on a phone a double tap zooms in on its point and keeps the picked cell, a drag
 * pans the zoomed board without picking, a pinch zooms; on desktop the wheel zooms about the cursor and a mouse drag
 * pans without picking.
 */
import { expect, test, type CDPSession, type Page } from '@playwright/test';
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

/** Page distance between two far cells: grows with the zoom. */
async function spread(page: Page): Promise<number> {
  const [a, b] = [await cell(page, 0), await cell(page, 16)];
  return Math.hypot(a.x - b.x, a.y - b.y);
}

async function startMatch(page: Page): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  // Own turn with a still board: bots' camera cues take the zoom over by design.
  await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', {
    timeout: 20_000,
  });
}

function touch(
  cdp: CDPSession,
  type: 'touchStart' | 'touchMove' | 'touchEnd',
  points: readonly Point[],
): Promise<unknown> {
  return cdp.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: points.map((p, id) => ({ x: p.x, y: p.y, id })),
  });
}

/**
 * A double tap 100 ms apart. The events carry their own time stamps (the board reads `PointerEvent.timeStamp`): under
 * load each CDP round trip can take long enough that two plain taps land past the 300 ms window, which no finger does.
 */
async function doubleTap(cdp: CDPSession, p: Point): Promise<void> {
  const t0 = Date.now() / 1000;
  const at = [{ x: p.x, y: p.y, id: 0 }];
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: at,
    timestamp: t0,
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
    timestamp: t0 + 0.03,
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: at,
    timestamp: t0 + 0.1,
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd',
    touchPoints: [],
    timestamp: t0 + 0.13,
  });
}

test('phone: double tap zooms in on its cell, a drag pans, a pinch zooms', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await startMatch(page);
  const cdp = await context.newCDPSession(page);
  // Start from the whole board.
  await page.evaluate(() => scrollTo(0, 0));
  const whole = await spread(page);

  const c = await cell(page, 9);
  await doubleTap(cdp, c);
  await expect.poll(() => spread(page)).toBeGreaterThan(whole * 1.4);
  await expect.poll(() => hook(page, 'selectedCell()')).toBe(9);
  // The zoom eases there: the cell is back under the finger once it settles (mid-ease it drifts 5–14 px).
  await expect
    .poll(async () => {
      const after = await cell(page, 9);
      return Math.hypot(after.x - c.x, after.y - c.y);
    })
    .toBeLessThan(4);

  await expect
    .poll(() => page.getByTestId('board-slot').evaluate((el) => el.style.touchAction))
    .toBe('none');
  const before = await cell(page, 9);
  const from = { x: before.x, y: before.y + 40 };
  await touch(cdp, 'touchStart', [from]);
  for (let k = 1; k <= 8; k++) await touch(cdp, 'touchMove', [{ x: from.x, y: from.y - k * 6 }]);
  await touch(cdp, 'touchEnd', []);
  const moved = await cell(page, 9);
  expect(moved.y - before.y).toBeLessThan(-20);
  expect(await hook(page, 'selectedCell()')).toBe(9);

  // Double tap again: back to the whole board.
  const p = { x: before.x, y: before.y + 60 };
  await doubleTap(cdp, p);
  await expect.poll(() => spread(page)).toBeLessThan(whole * 1.05);

  const mid = await cell(page, 4);
  await touch(cdp, 'touchStart', [
    { x: mid.x - 30, y: mid.y },
    { x: mid.x + 30, y: mid.y },
  ]);
  for (let k = 1; k <= 8; k++) {
    await touch(cdp, 'touchMove', [
      { x: mid.x - 30 - k * 4, y: mid.y },
      { x: mid.x + 30 + k * 4, y: mid.y },
    ]);
  }
  await touch(cdp, 'touchEnd', []);
  await expect.poll(() => spread(page)).toBeGreaterThan(whole * 1.4);
  await context.close();
});

test('desktop: the wheel zooms about the cursor, a mouse drag pans without picking', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await startMatch(page);
  await page.getByRole('button', { name: 'Центрувати' }).click();
  const whole = await spread(page);
  const c = await cell(page, 12);
  await page.mouse.move(c.x, c.y);
  await page.mouse.wheel(0, -100);
  await page.mouse.wheel(0, -100);
  await expect.poll(() => spread(page)).toBeGreaterThan(whole * 1.4);
  const kept = await cell(page, 12);
  expect(Math.hypot(kept.x - c.x, kept.y - c.y)).toBeLessThan(4);

  const before = await cell(page, 12);
  await page.mouse.move(c.x + 40, c.y + 40);
  await page.mouse.down();
  await page.mouse.move(c.x + 40, c.y - 20, { steps: 8 });
  await page.mouse.up();
  const after = await cell(page, 12);
  expect(after.y - before.y).toBeLessThan(-20);
  expect(await hook(page, 'selectedCell()')).toBeNull();
  await context.close();
});
