/**
 * Round 2 plan C3 (audit u4 C2): after a phone or tablet is turned, the buildings stood where the old canvas had its tiles
 * (in the sea, or none at all) until a reload. Each building must stay on its own tile through a turn and back.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

interface Spot {
  readonly x: number;
  readonly y: number;
}

interface Hooks {
  readonly cellOnPage: (c: number) => Spot | null;
  readonly buildingOnPage: (c: number) => Spot | null;
}

/** Every cell; the hook answers null for those without a building. */
const CELLS = Array.from({ length: 32 }, (_, i) => i);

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

/** The largest distance between a building and its tile's centre, in CSS px, and how many buildings were measured. */
async function drift(page: Page): Promise<{ worst: number; measured: number }> {
  return page.evaluate((cells) => {
    const hooks = (window as unknown as { __rollisleBoard?: Hooks }).__rollisleBoard;
    let worst = 0;
    let measured = 0;
    for (const c of cells) {
      const tile = hooks?.cellOnPage(c);
      const house = hooks?.buildingOnPage(c);
      if (!tile || !house) continue;
      measured++;
      worst = Math.max(worst, Math.hypot(house.x - tile.x, house.y - tile.y));
    }
    return { worst, measured };
  }, CELLS);
}

async function settledDrift(page: Page): Promise<{ worst: number; measured: number }> {
  // The canvas follows its slot after a debounce: wait until two reads agree.
  let last = await drift(page);
  await expect
    .poll(async () => {
      const now = await drift(page);
      const same = Math.abs(now.worst - last.worst) < 0.5 && now.measured === last.measured;
      last = now;
      return same && now.measured > 0;
    })
    .toBe(true);
  return last;
}

test('buildings stay on their tiles when a phone is turned sideways and back', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 750 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await startMatch(page);
  // The pack loads after the board: wait for its buildings.
  await expect
    .poll(async () => (await drift(page)).measured, { timeout: 20_000 })
    .toBeGreaterThan(10);
  const upright = await settledDrift(page);

  // A building stands towards its tile's outer edge, not on the centre: the tolerance is about a tile's size.
  const near = Math.max(30, upright.worst * 1.5);
  expect(upright.worst).toBeLessThan(near);

  await page.setViewportSize({ width: 750, height: 390 });
  await expect
    .poll(() =>
      page
        .locator('[data-testid="board-slot"] canvas')
        .evaluate((c) => c.getBoundingClientRect().width / c.getBoundingClientRect().height),
    )
    .toBeGreaterThan(1.2);
  const sideways = await settledDrift(page);
  expect(sideways.measured).toBe(upright.measured);
  expect(sideways.worst).toBeLessThan(near);

  await page.setViewportSize({ width: 390, height: 750 });
  await expect
    .poll(() =>
      page
        .locator('[data-testid="board-slot"] canvas')
        .evaluate((c) => c.getBoundingClientRect().width / c.getBoundingClientRect().height),
    )
    .toBeLessThan(1);
  const back = await settledDrift(page);
  expect(back.measured).toBe(upright.measured);
  expect(back.worst).toBeLessThan(near);
  await context.close();
});
