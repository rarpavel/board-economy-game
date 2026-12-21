/**
 * Island audit H2: after the browser loses and restores the WebGL context (a phone tab in the background, low memory,
 * a locked iOS screen), the board draws the island again, not only the buildings and tokens over the water.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('the island comes back after a WebGL context loss', async ({ browser }) => {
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
  // A still board on the own turn: nothing on it moves until the player rolls.
  await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', {
    timeout: 20_000,
  });

  const board = page.getByTestId('board-slot').locator('canvas');
  const before = await board.screenshot();

  const restored = await board.evaluate(async (canvas: HTMLCanvasElement) => {
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    const lose = gl?.getExtension('WEBGL_lose_context');
    if (gl === null || gl === undefined || lose === null || lose === undefined) return false;
    lose.loseContext();
    await new Promise((r) => setTimeout(r, 300));
    lose.restoreContext();
    await new Promise((r) => setTimeout(r, 500));
    return !gl.isContextLost();
  });
  expect(restored).toBe(true);

  // The same still board, drawn again from the restored context.
  await expect.poll(async () => (await board.screenshot()).equals(before)).toBe(true);
  await context.close();
});
