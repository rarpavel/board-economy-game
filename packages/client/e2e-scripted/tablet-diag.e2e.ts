/** Temporary diagnostics for the 1023×768 first-try stall of tablet-baselines on CI. Not for merge. */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

async function probe(page: Page, label: string, t0: number): Promise<void> {
  const r = await Promise.race([
    page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          let frames = 0;
          const start = performance.now();
          const tick = (): void => {
            frames += 1;
            if (performance.now() - start < 500) requestAnimationFrame(tick);
            else {
              const g = document
                .querySelector('[data-testid=open-settings]')
                ?.getBoundingClientRect();
              const imgs = [...document.images]
                .map((i) => `${i.complete ? 1 : 0}${i.naturalWidth}`)
                .join(',');
              resolve(
                `frames/500ms=${frames} gear=${g ? `${g.x.toFixed(1)},${g.y.toFixed(1)},${g.width}x${g.height}` : 'none'} vis=${document.visibilityState} imgs=${imgs} anims=${document.getAnimations().length}`,
              );
            }
          };
          requestAnimationFrame(tick);
        }),
    ),
    new Promise<string>((resolve) => setTimeout(() => resolve('NO ANSWER in 3 s'), 3000)),
  ]);
  console.log(`[diag ${label} +${((Date.now() - t0) / 1000).toFixed(1)}s] ${r}`);
}

for (const [width, height] of [
  [768, 1024],
  [1023, 768],
] as const) {
  test(`${width}×${height}: diag`, async ({ browser }) => {
    test.setTimeout(150_000);
    const context = await browser.newContext({ viewport: { width, height } });
    try {
      const page = await context.newPage();
      const t0 = Date.now();
      page.on('requestfinished', (req) => {
        const tm = req.timing();
        if (tm.responseEnd > 1500)
          console.log(`[diag ${width} slow ${Math.round(tm.responseEnd)} ms] ${req.url()}`);
      });
      page.on('console', (m) => {
        if (m.type() === 'error' || m.type() === 'warning')
          console.log(`[diag ${width} console.${m.type()}] ${m.text()}`);
      });
      await page.goto('/');
      console.log(`[diag ${width} goto done +${((Date.now() - t0) / 1000).toFixed(1)}s]`);
      await page.evaluate(() => document.fonts.ready);
      for (let i = 0; i < 4; i++) await probe(page, `${width} hub`, t0);
      const c0 = Date.now();
      const click = page.getByTestId('open-settings').click({ timeout: 90_000 });
      let done = false;
      void click.then(
        () => (done = true),
        () => (done = true),
      );
      while (!done && Date.now() - c0 < 90_000) {
        await probe(page, `${width} during click`, t0);
        await page.waitForTimeout(2000);
      }
      await click;
      console.log(`[diag ${width} click took ${Date.now() - c0} ms]`);
      await expect(page.getByTestId('hub-panel')).toBeVisible();
      await page.keyboard.press('Escape');
      if (width < height) {
        await openPlay(page);
        await page.getByRole('button', { name: 'Місця −' }).click();
        await page.getByRole('button', { name: 'Місця −' }).click();
        await page.getByRole('button', { name: 'Створити кімнату' }).click();
        await page.getByRole('button', { name: 'Старт' }).click();
        await page.locator('.role-card').first().click();
        const roll = page.getByRole('button', { name: 'Кинути', exact: true });
        await expect(roll).toBeVisible({ timeout: 20_000 });
        await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
        await roll.click();
        await page.getByRole('button', { name: 'Не купувати' }).click();
        await expect(page.getByTestId('auction-high')).toHaveText(/^Ставка 35, /, SETTLED);
      }
    } finally {
      const c = Date.now();
      await context.close();
      console.log(`[diag ${width} context.close took ${Date.now() - c} ms]`);
    }
  });
}
