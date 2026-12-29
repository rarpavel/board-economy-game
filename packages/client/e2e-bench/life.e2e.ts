/**
 * Island plan I-M5 guard (ADR 0004, amendment of 20.12.2026): the life layer on a still board draws at most 30 frames
 * a second (15 in «Економія»), each cheap, and stops asking for frames once it is switched off. Headless Chromium with
 * CPU ×4 at DPR 2 (phones), like the diorama bench; frame times get a 20 % margin over the baseline.
 */
import { expect, test } from '@playwright/test';
import { benchSeconds, machineSlowness } from './machine.ts';

/**
 * Headless Chromium (software GL), CPU ×4, DPR 2, 10 s, runs in the dev container (20.12.2026): 27–30 fps of ~57
 * animation frames a second, p95 2.8–4.2 ms per life frame, 11.9 draw calls; «Економія» 14.8 fps, p95 3.9–4.4 ms.
 */
const BASELINE = { frameP95: 4.2, drawsPerFrame: 11.9 };
const SECONDS = 10;
const IDLE_MS = 1500;

interface Result {
  lifeFps: number;
  frameP95: number;
  drawsPerFrame: number;
  rafPerSecond: number;
  resolution: number;
}

test.use({ deviceScaleFactor: 2 });

for (const economy of [false, true]) {
  test(`island life at DPR 2 with CPU ×4${economy ? ' in «Економія»' : ''} stays slow and cheap, then stops`, async ({
    page,
    browser,
  }) => {
    // Issue 341: a machine slower than the dev container gets the time limits stretched by as much.
    const slow = await machineSlowness(browser, 2);
    const seconds = benchSeconds(SECONDS, slow);
    await page.setViewportSize({ width: 800, height: 600 });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(`/bench/life.html?seconds=${seconds}&economy=${economy ? 1 : 0}`, {
      waitUntil: 'load',
    });
    const out = page.getByTestId('bench-result');
    await expect(out).toHaveAttribute('data-done', 'true', { timeout: (seconds + 60) * 1000 });
    const r = JSON.parse((await out.textContent()) ?? '{}') as Result;
    const rafs = (): Promise<number> =>
      page.evaluate(() => (window as Window & { __rafs?: number }).__rafs ?? 0);
    const before = await rafs();
    await page.waitForTimeout(IDLE_MS);
    const idleFrames = (await rafs()) - before;
    console.log(`life bench${economy ? ' economy' : ''}: ${JSON.stringify({ ...r, idleFrames })}`);

    const fps = economy ? 15 : 30;
    expect(r.resolution).toBe(2);
    expect(r.lifeFps).toBeGreaterThan((fps * 0.6) / slow.draw);
    expect(r.lifeFps).toBeLessThanOrEqual(fps + 1);
    // Animation frames keep coming at the display rate (60 Hz headless); only some of them step and draw.
    expect(r.rafPerSecond).toBeLessThan(65);
    expect(r.frameP95).toBeLessThanOrEqual(Math.max(6, BASELINE.frameP95 * 1.2) * slow.cpu);
    expect(r.drawsPerFrame).toBeLessThanOrEqual(BASELINE.drawsPerFrame * 1.2);
    expect(idleFrames).toBe(0);
  });
}
