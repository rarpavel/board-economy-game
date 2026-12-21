/**
 * Issue 103 decision 2 (D01): on desktop each player is a row with a 48 pt avatar, the nick cut with a tooltip,
 * and the board's water fills its column.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('desktop player rows have 48 pt avatars and the board column is filled', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();

  const row = page.getByTestId('player').first();
  await expect(row).toBeVisible({ timeout: 20_000 });
  const avatar = await row.locator('.rl-av').boundingBox();
  expect(avatar?.width).toBe(48);
  expect(avatar?.height).toBe(48);
  const nick = row.locator('.nick');
  await expect(nick).toHaveAttribute('title', (await nick.textContent()) ?? '');
  // Avatar left, cash on the right of the same row.
  const cash = await row.getByTestId('cash').boundingBox();
  expect((cash?.x ?? 0) > (avatar?.x ?? 0) + 48).toBe(true);
  // The role is the second line, under the nick, beside the avatar.
  const nickBox = await nick.boundingBox();
  const role = await row.locator('.role').first().boundingBox();
  expect(Math.abs((role?.x ?? 0) - (nickBox?.x ?? 0))).toBeLessThan(2);
  expect((role?.y ?? 0) > (nickBox?.y ?? 0)).toBe(true);
  expect((role?.y ?? 0) < (avatar?.y ?? 0) + 48).toBe(true);

  const wrap = await page.locator('.board-wrap').boundingBox();
  const canvas = await page.locator('.board-wrap canvas').boundingBox();
  // Round 2 plan C4: the canvas itself covers the column (no 600×390 box in the middle of the water).
  expect(wrap?.height ?? 0).toBeGreaterThan(600);
  expect(Math.abs((canvas?.height ?? 0) - (wrap?.height ?? 0))).toBeLessThan(2);
  expect(Math.abs((canvas?.width ?? 0) - (wrap?.width ?? 0))).toBeLessThan(2);
  await context.close();
});
