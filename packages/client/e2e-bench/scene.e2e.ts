/**
 * Re-audit r2 island 4 M4: the diorama bench on the scene a player gets, with the island's life on. `?scene=phone` is
 * a phone held upright (600 × 1300 at 1.3, 1.32 MP), `?scene=wide` the pixel budget on a tablet or a DPR 2 desktop
 * (600 × 390 at 3.07, 2.2 MP). The guard watches what does not depend on the runner's GPU, draw calls per frame and
 * texture memory, with the same 20% margin as diorama.e2e.ts; frame times are printed for the record.
 */
import { expect, test } from '@playwright/test';

interface Baseline {
  readonly drawsPerFrame: number;
  readonly textureMB: number;
}

/**
 * Headless Chromium (software GL), CPU ×4, 15 s, three runs in the dev container (21.12.2026): 8.1 draw calls per
 * frame in both; textures 31.9 MB (phone) and 51.9 MB (wide; it counts the island cached at the bench's first size
 * too, re-audit r2 island 4 M1). Frame times are not a device verdict: phone 21–23 fps (p95 50–67 ms), wide 10–12 fps
 * (p95 100–133 ms), against 50 and 32 fps of the 600 × 390 slice at DPR 1 and 2. Same day, skin atlases with mipmaps
 * (re-audit r2 island 4 M5): phone 38.4 MB; wide measured 36.8 MB after the cache fix (#548). Island re-audit r6
 * perf L5 (З424, 27.12): wide re-measured at 36.8 MB in two runs and its baseline lowered from 51.9, so a growth of a
 * third is caught again (draw calls 8.7 per frame in both, within the margin).
 */
const BASELINES: Record<'phone' | 'wide', Baseline> = {
  phone: { drawsPerFrame: 8.1, textureMB: 38.4 },
  wide: { drawsPerFrame: 8.1, textureMB: 36.8 },
};
const SECONDS = 15;
const IDLE_MS = 2000;

interface Result {
  fps: number;
  p95: number;
  resolution: number;
  drawsPerFrame: number;
  textureMB: number;
}

for (const scene of ['phone', 'wide'] as const) {
  test(`diorama bench on the ${scene} scene with life on: draw calls and texture memory do not regress`, async ({
    page,
  }) => {
    test.setTimeout((SECONDS + 90) * 1000);
    await page.addInitScript(() => {
      const w = window as Window & { __raf?: number };
      w.__raf = 0;
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb: FrameRequestCallback): number => {
        w.__raf = (w.__raf ?? 0) + 1;
        return raf(cb);
      };
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.goto(`/bench/diorama.html?seconds=${SECONDS}&scene=${scene}`);
    const out = page.getByTestId('bench-result');
    await expect(out).toHaveAttribute('data-done', 'true', { timeout: (SECONDS + 80) * 1000 });
    const r = JSON.parse((await out.textContent()) ?? '{}') as Result;
    const raf = (): Promise<number> =>
      page.evaluate(() => (window as Window & { __raf?: number }).__raf ?? 0);
    const before = await raf();
    await page.waitForTimeout(IDLE_MS);
    const idleFrames = (await raf()) - before;
    console.log(`diorama bench ${scene}: ${JSON.stringify({ ...r, idleFrames })}`);

    const base = BASELINES[scene];
    expect(r.resolution).toBe(scene === 'phone' ? 1.3 : 3.07);
    expect(r.drawsPerFrame).toBeLessThanOrEqual(base.drawsPerFrame * 1.2);
    expect(r.textureMB).toBeLessThanOrEqual(base.textureMB * 1.2);
    // Life off at the end: the idle board requests no frames.
    expect(idleFrames).toBe(0);
  });
}
