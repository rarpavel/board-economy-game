import { cpus } from 'node:os';
import { expect, test } from '@playwright/test';
import { machineSlowness } from './machine.ts';

test.use({ deviceScaleFactor: 2, viewport: { width: 800, height: 600 } });
test('probe', async ({ page, browser }) => {
  test.setTimeout(900_000);
  const res: Record<string, unknown> = { cpu: cpus()[0]?.model, n: cpus().length };
  res['A'] = await machineSlowness(browser, 2);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const go = async (url: string): Promise<unknown> => {
    await page.goto(url, { waitUntil: 'load' });
    const out = page.getByTestId('bench-result');
    await expect(out).toHaveAttribute('data-done', 'true', { timeout: 280_000 });
    return JSON.parse((await out.textContent()) ?? 'null');
  };
  for (const [k, q] of [
    ['P0', 'layers=0'],
    ['P1', 'layers=1'],
    ['P2', 'layers=2'],
    ['P4', 'layers=4'],
    ['P8', 'layers=8'],
    ['M0', 'layers=0&msaa=1'],
    ['M2', 'layers=2&msaa=1'],
  ] as const)
    res[k] = await go(`/bench/yardstick.html?${q}`);
  const d = (await go('/bench/diorama.html?seconds=20')) as Record<string, number>;
  res['dio'] = [d['fps'], d['p95'], d['over50'], d['frames']];
  for (const s of ['', 'skin=skin.fantasy', 'skin=skin.reef']) {
    const l = (await go(`/bench/life.html?seconds=10&${s}`)) as Record<string, number>;
    res[`life ${s}`] = [l['lifeFps'], l['frameP95'], l['rafPerSecond']];
  }
  console.log(`PROBE ${JSON.stringify(res)}`);
});
