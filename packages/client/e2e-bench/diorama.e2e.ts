/**
 * #79 guard: the diorama bench with CPU ×4 stays smooth enough on the runner. The target is p95 ≤ 20 ms and no frame
 * over 50 ms (motion-engine-requirements «Перевірка»); a software-rendered runner cannot promise that, so the guard
 * fails only on a regression of more than 20% from the committed baseline (BENCH_BASELINE below).
 */
import { expect, test } from '@playwright/test';

/**
 * Headless Chromium (software GL), CPU ×4, 15 s, three runs on 17.12.2026 in the dev container: ~54 fps, p95 33.3 ms
 * (vsync-quantised: every other frame), 1–2 frames over 50 ms (texture upload at start). over50 is taken at the
 * worst run.
 */
const BENCH_BASELINE = { p95: 33.3, over50: 2 } as const;
const SECONDS = 15;

test('diorama bench with CPU ×4 does not regress', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.goto(`/bench/diorama.html?seconds=${SECONDS}`);
  const out = page.getByTestId('bench-result');
  await expect(out).toHaveAttribute('data-done', 'true', { timeout: (SECONDS + 60) * 1000 });
  const r = JSON.parse((await out.textContent()) ?? '{}') as {
    fps: number;
    p95: number;
    max: number;
    over50: number;
  };
  console.log(`diorama bench: ${JSON.stringify(r)}`);
  expect(r.p95).toBeLessThanOrEqual(Math.max(20, BENCH_BASELINE.p95 * 1.2));
  expect(r.over50).toBeLessThanOrEqual(Math.ceil(BENCH_BASELINE.over50 * 1.2));
});
