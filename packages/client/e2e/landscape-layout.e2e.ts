/**
 * Issue 104 decision 1 (L01/L02): a phone held sideways keeps every decision in the right panel; nothing covers the
 * board and the page does not scroll. UI redesign M4a: the island fills the screen under the panel (the phone frame),
 * so «the board» is the part of the canvas beside the panel, where the camera fits the island.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

type Box = { x: number; y: number; width: number; height: number };

async function box(l: Locator): Promise<Box> {
  const b = await l.boundingBox();
  if (b === null) throw new Error('no box');
  return b;
}

/** The canvas beside the decision column (the frame's canvas runs under the column). */
async function boardBeside(page: Page): Promise<Box> {
  const canvas = await box(page.locator('.board-wrap canvas'));
  const panel = await box(page.locator('.match-area--panel'));
  if (panel.x > canvas.x + canvas.width / 2) return { ...canvas, width: panel.x - canvas.x };
  const left = panel.x + panel.width;
  return { ...canvas, x: left, width: canvas.x + canvas.width - left };
}

function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

async function fitsTheScreen(page: Page): Promise<void> {
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= window.innerWidth &&
        document.documentElement.scrollHeight <= window.innerHeight,
    ),
  ).toBe(true);
}

for (const [width, height] of [
  [640, 360],
  [844, 390],
] as const) {
  test(`${width}×${height}: role pick and the turn sit beside the board`, async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: true });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();

    await expect(page.locator('main.screen.match.phoneLandscape')).toBeVisible();
    const canvas = page.locator('.board-wrap canvas');
    await expect(canvas).toBeVisible({ timeout: 20_000 });
    const rolePick = page.getByTestId('role-pick');
    await expect(rolePick).toBeVisible();
    expect(intersects(await box(rolePick), await boardBeside(page))).toBe(false);
    await fitsTheScreen(page);

    await page.locator('.role-card').first().click();
    const roll = page.getByRole('button', { name: /^Кинути/ });
    await expect(roll).toBeVisible({ timeout: 60_000 });
    const board = await boardBeside(page);
    const bar = await box(page.locator('.action-bar'));
    expect(intersects(bar, board)).toBe(false);
    // The board keeps at least half the height (at 640 its column width limits it).
    expect(board.height).toBeGreaterThan(height * 0.5);
    // Main button at the bottom right, a thumb's reach (decision 1).
    const button = await box(roll);
    expect(button.x).toBeGreaterThan(width / 2);
    expect(button.y + button.height).toBeGreaterThan(height * 0.75);
    expect(button.height).toBeGreaterThanOrEqual(44);
    await fitsTheScreen(page);
    expect(errors).toEqual([]);
    await context.close();
  });
}

test('a match opened in portrait shows the whole board after turning sideways', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  await expect(page.getByRole('button', { name: /^Кинути/ })).toBeVisible({ timeout: 60_000 });

  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('main.screen.match.phoneLandscape')).toBeVisible();
  const canvas = await box(page.locator('.board-wrap canvas'));
  const wrap = await box(page.locator('.board-wrap'));
  // Inside its cell, not cut at the top or bottom.
  expect(canvas.y).toBeGreaterThanOrEqual(wrap.y - 1);
  expect(canvas.y + canvas.height).toBeLessThanOrEqual(wrap.y + wrap.height + 1);
  expect(canvas.x + canvas.width).toBeLessThanOrEqual(wrap.x + wrap.width + 1);
  await fitsTheScreen(page);
  await context.close();
});
