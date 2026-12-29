/**
 * #79 guard: the diorama bench with CPU ×4 stays smooth enough on the runner. The target is p95 ≤ 20 ms and no frame
 * over 50 ms (motion-engine-requirements «Перевірка»); a software-rendered runner cannot promise that, so the guard
 * fails only on a regression of more than 20% from the committed baseline of each profile (BASELINES below).
 *
 * Island audit 4 (M2): DPR 1 alone misses fill-rate regressions, and phones render at DPR 2, so the bench runs at
 * both. Draw calls per frame and texture memory do not depend on the runner's GPU: they get the same 20% margin.
 */
import { expect, test } from '@playwright/test';
import { benchSeconds, longFrameMs, machineSlowness } from './machine.ts';

interface Baseline {
  readonly p95: number;
  readonly over50: number;
  readonly drawsPerFrame: number;
  readonly textureMB: number;
}

/**
 * Headless Chromium (software GL), CPU ×4, 15 s, three runs in the dev container. over50 is taken at the worst run.
 * DPR 1 (17.12.2026): ~54 fps, p95 33.3 ms (vsync-quantised: every other frame), 1–2 frames over 50 ms (texture upload
 * at start). DPR 2 (20.12.2026): 27–35 fps, p95 33.4–50.1 ms, 3–24 frames over 50 ms; both: 9 draw calls per frame,
 * 22.1 MB (DPR 1) and 29 MB (DPR 2) of textures. 21.12.2026 (re-audit r2 island 4 M5, approved by Pasha): skin atlases
 * get mipmaps, +6.7 MB → 28.8 MB (DPR 1) and 35.6 MB (DPR 2).
 */
const BASELINES: Record<1 | 2, Baseline> = {
  1: { p95: 33.3, over50: 2, drawsPerFrame: 9, textureMB: 28.8 },
  2: { p95: 50.1, over50: 24, drawsPerFrame: 9, textureMB: 35.6 },
};
const SECONDS = 15;
/** How long the finished bench, with the board's ticker stopped, is watched for animation frames. */
const IDLE_MS = 2000;

interface Result {
  fps: number;
  p95: number;
  max: number;
  over50: number;
  resolution: number;
  drawsPerFrame: number;
  textureMB: number;
  systemTicks: number;
}

for (const dpr of [1, 2] as const) {
  test.describe(`DPR ${dpr}`, () => {
    test.use({ deviceScaleFactor: dpr });

    test(`diorama bench at DPR ${dpr} with CPU ×4 does not regress, and the idle board requests no frames`, async ({
      page,
      browser,
    }) => {
      // Issue 341: the time limits below hold for the dev container; a slower machine gets them stretched by as much.
      const machine = await machineSlowness(browser, dpr);
      const slow = machine.draw;
      const seconds = benchSeconds(SECONDS, machine);
      // Counts every requestAnimationFrame call, PixiJS's own tickers included (they call it at request time).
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
      await page.goto(`/bench/diorama.html?seconds=${seconds}&long=${longFrameMs(machine)}`);
      const out = page.getByTestId('bench-result');
      await expect(out).toHaveAttribute('data-done', 'true', {
        timeout: (seconds + 60) * 1000,
      });
      const r = JSON.parse((await out.textContent()) ?? '{}') as Result;

      const raf = (): Promise<number> =>
        page.evaluate(() => (window as Window & { __raf?: number }).__raf ?? 0);
      const before = await raf();
      await page.waitForTimeout(IDLE_MS);
      const idleFrames = (await raf()) - before;
      console.log(`diorama bench DPR ${dpr}: ${JSON.stringify({ ...r, idleFrames })}`);

      const base = BASELINES[dpr];
      expect(r.resolution).toBe(dpr);
      expect(r.p95).toBeLessThanOrEqual(Math.max(20, base.p95 * 1.2) * slow);
      expect(r.over50).toBeLessThanOrEqual(Math.ceil(base.over50 * 1.2));
      expect(r.drawsPerFrame).toBeLessThanOrEqual(base.drawsPerFrame * 1.2);
      expect(r.textureMB).toBeLessThanOrEqual(base.textureMB * 1.2);
      // Island audit 4 (M1): PixiJS's scheduler (texture GC) runs on the board's frames, and only on them.
      expect(r.systemTicks).toBeGreaterThan(0);
      expect(idleFrames).toBe(0);
    });
  });
}
