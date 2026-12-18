/**
 * #117 decision 6 (design audit Z19): the island and the Ukrainian skin differ in five places on the same board state,
 * at a phone and a desktop size. Each region's mean colour must move by more than THRESHOLD (RGB distance).
 */
import { expect, test } from '@playwright/test';

type Means = Record<'water' | 'shore' | 'ground' | 'centre' | 'ornament', [number, number, number]>;
const THRESHOLD = 30;
const SIZES = [
  [360, 640],
  [1440, 900],
] as const;

async function means(
  page: import('@playwright/test').Page,
  skin: string,
  w: number,
  h: number,
): Promise<Means> {
  await page.setViewportSize({ width: w, height: h + 40 });
  await page.goto(`/bench/skins.html?skin=${skin}&w=${w}&h=${h}`);
  const out = page.getByTestId('skins-result');
  await expect(out).toHaveAttribute('data-done', 'true', { timeout: 60_000 });
  return JSON.parse((await out.textContent()) ?? '{}') as Means;
}

for (const [w, h] of SIZES) {
  test(`island and Ukrainian boards differ in the five Z19 regions at ${w}×${h}`, async ({
    page,
  }) => {
    const island = await means(page, 'skin.island', w, h);
    await page.screenshot({ path: test.info().outputPath(`island-${w}x${h}.png`) });
    const ua = await means(page, 'skin.ua', w, h);
    await page.screenshot({ path: test.info().outputPath(`ua-${w}x${h}.png`) });
    for (const region of ['water', 'shore', 'ground', 'centre', 'ornament'] as const) {
      const [a, b] = [island[region], ua[region]];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      expect(d, `${region}: island ${a.join(',')} vs ua ${b.join(',')}`).toBeGreaterThan(THRESHOLD);
    }
    // The centre piece and the ornament are drawn, not just the ground and water under them.
    for (const [piece, under] of [
      ['centre', 'ground'],
      ['ornament', 'water'],
    ] as const) {
      const [a, b] = [island[piece], island[under]];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      expect(d, `island ${piece} ${a.join(',')} vs its ${under} ${b.join(',')}`).toBeGreaterThan(
        THRESHOLD,
      );
    }
  });
}
