/**
 * Re-audit r2 i4 L2: between `webglcontextlost` and the restore the canvas draws nothing; the board's water shows then
 * instead of a white board across the screen.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('a lost WebGL context leaves water, not white', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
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

  const board = page.getByTestId('board-slot').locator('canvas');
  const lost = await board.evaluate(async (canvas: HTMLCanvasElement) => {
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    const lose = gl?.getExtension('WEBGL_lose_context');
    if (gl === null || gl === undefined || lose === null || lose === undefined) return false;
    lose.loseContext();
    await new Promise((r) => setTimeout(r, 300));
    return gl.isContextLost();
  });
  expect(lost).toBe(true);
  await expect(board).toHaveAttribute('data-context-lost', '');
  // The middle of the board, as the page shows it: the water token (#9ccfd2), not white.
  const box = await board.boundingBox();
  if (box === null) throw new Error('no board box');
  const shot = await page.screenshot({ clip: box });
  const rgb = await page.evaluate(async (b64) => {
    const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
    const bitmap = await createImageBitmap(blob);
    const c = new OffscreenCanvas(bitmap.width, bitmap.height);
    const g = c.getContext('2d');
    if (g === null) throw new Error('no 2d context');
    g.drawImage(bitmap, 0, 0);
    return Array.from(g.getImageData(bitmap.width >> 1, bitmap.height >> 1, 1, 1).data.slice(0, 3));
  }, shot.toString('base64'));
  const [r, gr, b] = rgb as [number, number, number];
  expect(Math.abs(r - 0x9c) + Math.abs(gr - 0xcf) + Math.abs(b - 0xd2)).toBeLessThan(24);
  await context.close();
});
