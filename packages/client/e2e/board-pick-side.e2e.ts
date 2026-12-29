/**
 * Re-audit r2 i2 M3: a cell on the island's sides, where the isometric view makes the steps shortest, comes near a
 * finger's 44 px when picked on a phone (it stopped at 26–31 px: the pick was sized by the step from cell 0 to 1).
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

async function step(page: Page, cell: number): Promise<number> {
  const c = await hook<Point>(page, `cellOnPage(${cell})`);
  const a = await hook<Point>(page, `cellOnPage(${cell - 1})`);
  const b = await hook<Point>(page, `cellOnPage(${cell + 1})`);
  return Math.min(Math.hypot(c.x - a.x, c.y - a.y), Math.hypot(c.x - b.x, c.y - b.y));
}

test('phone: a picked side cell grows to about a finger', async ({ browser }) => {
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
  await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', {
    timeout: 20_000,
  });
  await cameraAtRest(page);

  const before = await step(page, 7);
  const at = await hook<Point>(page, 'cellOnPage(7)');
  await page.touchscreen.tap(at.x, at.y);
  await expect(page.getByTestId('cell-card')).toBeVisible();
  // The camera waits out the double-tap window, then eases in.
  let last = NaN;
  await expect
    .poll(
      async () => {
        const s = await step(page, 7);
        const still = Math.abs(s - last) < 0.2;
        last = s;
        return still && s > before;
      },
      { intervals: [200], timeout: 10_000 },
    )
    .toBe(true);
  expect(last).toBeGreaterThanOrEqual(38);
  await context.close();
});
