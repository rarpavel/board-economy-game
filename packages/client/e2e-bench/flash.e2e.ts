/**
 * Issue 108, WCAG 2.3.1 (spec §25 З771): no board flashes more than three times a second over a quarter of 10° of
 * vision, neither through the events of a match nor still with its skin's own life. The board is that of a 1920–2300 px
 * window; docs/a11y/wcag-report.md lists the other sizes measured by hand. Add a skin's id to SKINS when it comes, and
 * to LIVING when it gets its own life. The frames are stepped by hand, so a slow runner changes nothing.
 */
import { expect, test } from '@playwright/test';
import type { FlashBenchResult } from '../bench/flash.ts';
import { CHANGES_LIMIT } from '../bench/flashMeter.ts';

const SKINS = ['ua', 'island', 'fantasy', 'space', 'steam', 'reef'] as const;
const LIVING = ['fantasy', 'space', 'steam', 'reef'] as const;

const RUNS = [
  ...SKINS.map((skin) => ({ skin, scene: 'scene=play' })),
  // The events closest together: «Швидкі» while the board catches up.
  { skin: 'ua', scene: 'scene=play&motion=fast&speed=2' },
  // Slow by design: half the frames show it as well.
  ...LIVING.map((skin) => ({ skin, scene: 'scene=life&fps=30' })),
];

for (const { skin, scene } of RUNS)
  test(`${skin}, ${scene}: flashes stay under the limit`, async ({ page }) => {
    // 45 to 90 s in the dev container; the slowest runners draw four times slower (issue 341).
    test.setTimeout(660_000);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(`/bench/flash.html?skin=skin.${skin}&size=wide&${scene}`);
    const out = page.getByTestId('bench-result');
    await expect(out).toHaveAttribute('data-done', 'true', { timeout: 600_000 });
    const r = JSON.parse((await out.textContent()) ?? '{}') as FlashBenchResult;
    console.log(`flash ${skin} ${scene}: ${JSON.stringify(r)}`);
    expect(r.frames).toBeGreaterThan(500);
    // Something was seen: the dice of a match, the skin's life on a still board.
    if (scene.startsWith('scene=play')) expect(r.general).toBeGreaterThan(0);
    else expect(r.skinLife).toBe(true);
    expect(r.general).toBeLessThanOrEqual(CHANGES_LIMIT);
    expect(r.red).toBeLessThanOrEqual(CHANGES_LIMIT);
  });
