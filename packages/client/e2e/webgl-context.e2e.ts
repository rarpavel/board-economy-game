/**
 * Island audit H2: after the browser loses and restores the WebGL context (a phone tab in the background, low memory,
 * a locked iOS screen), the board draws the island again, not only the buildings and tokens over the water.
 *
 * A still board is not a frozen picture since island plan I-M5: the water, the flags and the turn ring live on it. Two
 * shots of it a second apart differ in about 0.3 % of their pixels; an island lost to the context differs in a third.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

/** Share of pixels (0–1) whose colour differs by more than a hint between two PNG shots of the same size. */
function changed(page: Page, a: Buffer, b: Buffer): Promise<number> {
  return page.evaluate(
    async ([pa, pb]) => {
      const pixels = async (b64: string): Promise<Uint8ClampedArray> => {
        const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
        const bitmap = await createImageBitmap(blob);
        const c = new OffscreenCanvas(bitmap.width, bitmap.height);
        const g = c.getContext('2d');
        if (g === null) throw new Error('no 2d context');
        g.drawImage(bitmap, 0, 0);
        return g.getImageData(0, 0, bitmap.width, bitmap.height).data;
      };
      const [x, y] = [await pixels(pa ?? ''), await pixels(pb ?? '')];
      if (x.length !== y.length) return 1;
      let n = 0;
      for (let i = 0; i < x.length; i += 4) {
        const d =
          Math.abs((x[i] ?? 0) - (y[i] ?? 0)) +
          Math.abs((x[i + 1] ?? 0) - (y[i + 1] ?? 0)) +
          Math.abs((x[i + 2] ?? 0) - (y[i + 2] ?? 0));
        if (d > 30) n++;
      }
      return n / (x.length / 4);
    },
    [a.toString('base64'), b.toString('base64')],
  );
}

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

  // The same still board, drawn again from the restored context: only what lives on it differs.
  await expect.poll(async () => changed(page, before, await board.screenshot())).toBeLessThan(0.02);
  await context.close();
});
