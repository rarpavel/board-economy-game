/**
 * Island plan I-R1: the board canvas follows its slot. Its backing store matches what the page shows (no 1200 px
 * canvas for a 328 px board), a phone turned sideways lays the island out for the wide canvas, and a wider window
 * gives a sharper canvas, not a stretched one.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

interface Canvas {
  readonly backing: number;
  readonly css: number;
  readonly cssHeight: number;
}

async function canvas(page: Page): Promise<Canvas> {
  return page.locator('[data-testid="board-slot"] canvas').evaluate((c: HTMLCanvasElement) => {
    const r = c.getBoundingClientRect();
    return { backing: c.width, css: r.width, cssHeight: r.height };
  });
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

test('a phone at DPR 3 backs the board at what it shows; turned sideways the board is wide', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await startMatch(page);
  // Before I-R1: 600 × 2 = 1200 backing px for about 328 CSS px.
  await expect
    .poll(async () => {
      const c = await canvas(page);
      return c.backing / c.css;
    })
    .toBeLessThan(2.3);
  const upright = await canvas(page);
  expect(upright.cssHeight / upright.css).toBeGreaterThan(0.8);

  await page.setViewportSize({ width: 640, height: 360 });
  await expect
    .poll(async () => {
      const c = await canvas(page);
      return c.cssHeight / c.css;
    })
    .toBeLessThan(0.7);
  // Cells are still where the island puts them for the new canvas: a far cell is inside it.
  const cell = await page.evaluate(() =>
    (
      window as unknown as {
        __rollisleBoard?: { cellOnPage: (c: number) => { x: number; y: number } | null };
      }
    ).__rollisleBoard?.cellOnPage(18),
  );
  const box = await page.locator('[data-testid="board-slot"] canvas').boundingBox();
  expect(cell).toBeTruthy();
  expect(box).toBeTruthy();
  if (cell && box) {
    expect(cell.y).toBeGreaterThan(box.y);
    expect(cell.y).toBeLessThan(box.y + box.height);
  }
  await context.close();
});

test('a wider desktop window gives the board more backing pixels', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await startMatch(page);
  await expect.poll(async () => (await canvas(page)).backing).toBeGreaterThan(0);
  const narrow = await canvas(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect.poll(async () => (await canvas(page)).css).toBeGreaterThan(narrow.css * 1.2);
  await expect
    .poll(async () => {
      const c = await canvas(page);
      return c.backing / c.css;
    })
    .toBeGreaterThan(0.95);
  await context.close();
});
