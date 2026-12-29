/**
 * Spec §25 З610: a skin's own life on a still board, headless with CPU ×4 at DPR 2 (a weak phone), like the island's
 * (life.e2e.ts). It stays as slow and nearly as cheap, and is gone in «Економія», in «Менше руху» and on other skins,
 * which do not even load its file. Add a skin's id to SKINS when it gets its own life.
 */
import { expect, test } from '@playwright/test';
import { benchSeconds, machineSlowness } from './machine.ts';

const SKINS = ['fantasy', 'space', 'steam', 'reef'] as const;
const SECONDS = 6;

interface Result {
  lifeFps: number;
  frameP95: number;
  drawsPerFrame: number;
  skinLife: boolean;
}

test.use({ deviceScaleFactor: 2 });

async function run(
  page: import('@playwright/test').Page,
  query: string,
  seconds: number,
): Promise<{ readonly r: Result; readonly modules: readonly string[] }> {
  const modules: string[] = [];
  page.on('request', (q) => {
    const m = /\/board\/skinLife\/(\w+)\.ts/.exec(q.url());
    if (m?.[1] !== undefined && m[1] !== 'index' && m[1] !== 'kit') modules.push(m[1]);
  });
  await page.setViewportSize({ width: 800, height: 600 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(`/bench/life.html?seconds=${seconds}&${query}`, { waitUntil: 'load' });
  const out = page.getByTestId('bench-result');
  await expect(out).toHaveAttribute('data-done', 'true', { timeout: (seconds + 60) * 1000 });
  const r = JSON.parse((await out.textContent()) ?? '{}') as Result;
  console.log(`skin life ${query}: ${JSON.stringify(r)}`);
  return { r, modules };
}

for (const skin of SKINS) {
  test(`${skin} lives its own life, cheaply, at DPR 2 with CPU ×4`, async ({ page, browser }) => {
    // Issue 341: a machine slower than the dev container gets the time limits stretched by as much.
    const slow = await machineSlowness(browser, 2);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const { r, modules } = await run(page, `skin=skin.${skin}`, benchSeconds(SECONDS, slow));
    expect(r.skinLife).toBe(true);
    expect(modules).toEqual([skin]);
    expect(r.lifeFps).toBeGreaterThan(18 / slow.draw);
    expect(r.lifeFps).toBeLessThanOrEqual(31);
    // Runs in the dev container (28.12.2026): p95 3.8–6.6 ms, 6.6–8.5 draw calls (the island alone 2.5–3.4 and 6.6).
    expect(r.frameP95).toBeLessThanOrEqual(10 * slow.cpu);
    expect(r.drawsPerFrame).toBeLessThanOrEqual(16);
  });

  test(`${skin} is still in «Економія» and «Менше руху»`, async ({ page }) => {
    for (const query of ['economy=1', 'motion=reduced']) {
      const { r, modules } = await run(page, `skin=skin.${skin}&${query}`, 1);
      expect(r.skinLife, query).toBe(false);
      expect(modules, query).toEqual([]);
    }
  });
}

test('the Ukrainian board and the island load no skin life', async ({ page }) => {
  for (const skin of ['ua', 'island']) {
    const { r, modules } = await run(page, `skin=skin.${skin}`, 1);
    expect(r.skinLife, skin).toBe(false);
    expect(modules, skin).toEqual([]);
  }
});
