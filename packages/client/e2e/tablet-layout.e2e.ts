/**
 * Issue 105 decision 3: a tablet held sideways (1023×768) uses the desktop grid with narrower columns; held upright
 * (768×1024) the board spans the width above the cards.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

async function startMatch(page: Page): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  await expect(page.getByRole('button', { name: /^Кинути/ })).toBeVisible({ timeout: 60_000 });
}

test('1023×768: players, board and panel side by side', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 1023, height: 768 },
    hasTouch: true,
  });
  const page = await context.newPage();
  await startMatch(page);
  await expect(page.locator('main.screen.match.tablet.side-grid')).toBeVisible();
  const players = await page.locator('.match-area--players').boundingBox();
  const board = await page.locator('.board-wrap canvas').boundingBox();
  const bar = await page.locator('.action-bar').boundingBox();
  if (players === null || board === null || bar === null) throw new Error('no boxes');
  expect(players.width).toBeCloseTo(168, 0);
  expect(players.x + players.width).toBeLessThanOrEqual(board.x);
  expect(board.x + board.width).toBeLessThanOrEqual(bar.x);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await context.close();
});

test('768×1024: the board spans the width above the cards', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 768, height: 1024 },
    hasTouch: true,
  });
  const page = await context.newPage();
  await startMatch(page);
  await expect(page.locator('main.screen.match.tablet')).toBeVisible();
  await expect(page.locator('main.screen.match.side-grid')).toHaveCount(0);
  const board = await page.locator('.board-wrap canvas').boundingBox();
  const bar = await page.locator('.action-bar').boundingBox();
  if (board === null || bar === null) throw new Error('no boxes');
  expect(board.width).toBeGreaterThan(700);
  expect(bar.y).toBeGreaterThanOrEqual(board.y + board.height - 1);
  await context.close();
});

test('1280×600: a short wide window keeps the whole board in its row', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 600 } });
  const page = await context.newPage();
  await startMatch(page);
  await expect(page.locator('main.screen.match.tablet.side-grid')).toBeVisible();
  const board = await page.locator('.board-wrap canvas').boundingBox();
  const wrap = await page.locator('.board-wrap').boundingBox();
  if (board === null || wrap === null) throw new Error('no boxes');
  expect(board.y).toBeGreaterThanOrEqual(wrap.y - 1);
  expect(board.y + board.height).toBeLessThanOrEqual(wrap.y + wrap.height + 1);
  expect(board.y + board.height).toBeLessThanOrEqual(600);
  await context.close();
});
