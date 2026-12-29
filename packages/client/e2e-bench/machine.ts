/**
 * How much slower than the dev container this machine is, so the benches' time limits mean the same on both. The
 * limits were measured in the container; the nightly of 29.12, the first to reach the benches on a GitHub runner, drew
 * the same build about 2.5 times slower and failed six of them (issue 341).
 *
 * The yardstick knows nothing of the game: `draw` is PixiJS alone drawing sprites on a canvas of the bench's size
 * (bench/yardstick.ts), `cpu` an arithmetic loop, both under the benches' CPU ×4. On 11 runners (29.12: EPYC 7763, 9V45,
 * 9V74, Xeon 6973P, 6975P) `draw` at DPR 2 came to 1.9–4.1, and the board was slower by the same within 10 %; plain WebGL
 * quads told 2.6 where the board was 4.1 times slower. A slower game therefore does not move it and still fails. A
 * machine as fast as the container or faster keeps the limits as written (never below 1), and past CEILING a machine
 * is not excused any further.
 */
import { expect, type Browser } from '@playwright/test';

/** Layers of the yardstick: the same pixels at both sizes, enough to take several display ticks. */
const LAYERS = { 1: 32, 2: 8 } as const;

/** The dev container (29.12.2026, seven runs), ms: draw 136–148 at both sizes (once 169), cpu 21–32. */
const REFERENCE = { draw: { 1: 148, 2: 148 }, cpu: 31.7 } as const;
const CEILING = 4;

export interface Slowness {
  /** For what the software GL limits: time between frames, frames a second. */
  readonly draw: number;
  /** For what the main thread limits: script time of a frame. */
  readonly cpu: number;
}

/**
 * Seconds of a bench stretched so that a slower machine draws about as many frames: a p95 over a few dozen frames is
 * mostly the first ones, where the script is not compiled yet.
 */
export const benchSeconds = (seconds: number, slow: Slowness): number =>
  Math.ceil(seconds * slow.draw);

/**
 * The diorama's «frame over 50 ms» on this machine. Frames end on display ticks and 50 ms is three of them, so a
 * stretched bound is a whole number of ticks too, the nearest one (plus 1 ms for the clock): 62 ms would count every
 * frame of four ticks as long. Within three ticks the bound stays 50 ms.
 */
export const longFrameMs = (slow: Slowness): number => {
  const ticks = Math.round(3 * slow.draw);
  return ticks <= 3 ? 50 : ticks * (1000 / 60) + 1;
};

const slowness = (ms: number, reference: number): number =>
  Math.min(CEILING, Math.max(1, ms / reference));

export async function machineSlowness(browser: Browser, dpr: 1 | 2): Promise<Slowness> {
  const context = await browser.newContext({
    viewport: { width: 800, height: 600 },
    deviceScaleFactor: dpr,
  });
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const cpu = await page.evaluate(() => {
      const middle = (xs: number[]): number => xs.sort((a, b) => a - b)[xs.length >> 1] ?? 0;

      const loops: number[] = [];
      for (let k = 0; k < 9; k += 1) {
        const from = performance.now();
        let x = k + 1;
        for (let i = 0; i < 5_000_000; i += 1) x = (Math.imul(x, 1_103_515_245) + 12_345) | 0;
        // The result is used, so the loop is not optimised away.
        if (x === 0.5) throw new Error('unreachable');
        loops.push(performance.now() - from);
      }
      return middle(loops);
    });
    await page.goto(`/bench/yardstick.html?layers=${LAYERS[dpr]}`, { waitUntil: 'load' });
    const out = page.getByTestId('bench-result');
    await expect(out).toHaveAttribute('data-done', 'true', { timeout: 60_000 });
    const draw = Number(await out.textContent());
    expect(draw).toBeGreaterThan(0);
    const s = {
      draw: slowness(draw, REFERENCE.draw[dpr]),
      cpu: slowness(cpu, REFERENCE.cpu),
    };
    console.log(`machine at DPR ${dpr}: ${JSON.stringify({ ms: { draw, cpu }, slowness: s })}`);
    return s;
  } finally {
    await context.close();
  }
}
