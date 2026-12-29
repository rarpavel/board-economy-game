/**
 * Issue 108, WCAG 2.3.1 (spec §25 З771): no board flashes more than three times a second over a quarter of 10° of
 * vision, neither through every event of a match nor still with its skin's own life. On the widest board, where
 * everything on it is largest. Add a skin's id to SKINS when it comes, and to LIVING when it gets its own life. The
 * frames are stepped by hand, so a slow runner changes nothing.
 */
import { expect, test } from '@playwright/test';
import type { FlashBenchResult } from '../bench/flash.ts';
import { CHANGES_LIMIT } from '../bench/flashMeter.ts';

const SKINS = ['ua', 'island', 'fantasy', 'space'] as const;
const LIVING = ['fantasy', 'space'] as const;

const RUNS = [
  ...SKINS.map((skin) => ({ skin, scene: 'scene=play' })),
  // Slow by design: half the frames show it as well.
  ...LIVING.map((skin) => ({ skin, scene: 'scene=life&fps=30' })),
];

for (const { skin, scene } of RUNS)
  test(`${skin}, ${scene}: flashes stay under the limit`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(`/bench/flash.html?skin=skin.${skin}&size=wide&${scene}`);
    const out = page.getByTestId('bench-result');
    await expect(out).toHaveAttribute('data-done', 'true', { timeout: 110_000 });
    const r = JSON.parse((await out.textContent()) ?? '{}') as FlashBenchResult;
    console.log(`flash ${skin} ${scene}: ${JSON.stringify(r)}`);
    expect(r.frames).toBeGreaterThan(1000);
    expect(r.general).toBeLessThanOrEqual(CHANGES_LIMIT);
    expect(r.red).toBeLessThanOrEqual(CHANGES_LIMIT);
  });
