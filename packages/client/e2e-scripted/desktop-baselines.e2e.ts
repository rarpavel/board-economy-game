/**
 * Issue 103: visual baselines of the desktop layout at 1024×640, 1024×768 and 1440×900 (threshold as #92, 0.2%).
 * The scripted server (every roll 1 + 2, host first) makes the states repeatable: role pick, the turn before the
 * roll, the buy card on cell 3, the auction after declining, and the hub with the Settings panel. What changes on
 * its own is hidden: the board canvas (software WebGL), the clock, timer rings and «Запас».
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

/** Role portraits and card art come with the skin pack: wait until every picture on the page is there. */
async function picturesLoaded(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    [...document.images].every((i) => i.complete && i.naturalWidth > 0),
  );
}

/**
 * Round 2: the «Твій хід» banner comes and goes, and the players' portraits (H7) load after the HUD shows: wait for
 * both, or a screenshot catches one of them half-way.
 */
async function steady(page: Page): Promise<void> {
  await expect(page.getByTestId('turn-banner')).toHaveCount(0, SETTLED);
  await picturesLoaded(page);
}

const OPTIONS = { maxDiffPixelRatio: 0.002, animations: 'disabled' } as const;

const STYLE = 'canvas, [data-testid="clock"], .timer, .zapas { visibility: hidden !important; }';

for (const [width, height] of [
  [1024, 640],
  [1024, 768],
  [1440, 900],
] as const) {
  const size = `${width}x${height}`;
  for (const rep of [1, 2, 3])
    test(`#${rep} ${width}×${height}: desktop states match their baselines`, async ({
      browser,
    }) => {
      // Many states, each waiting up to SETTLED for a still board: a loaded CI runner needs more than 60 s.
      test.setTimeout(120_000);
      const context = await browser.newContext({ viewport: { width, height } });
      try {
        const page = await context.newPage();
        const t0 = Date.now();
        const log = (m: string): void => console.log(`DIAG ${size} +${Date.now() - t0}ms ${m}`);
        page.on('framenavigated', (fr) => {
          if (fr === page.mainFrame()) log(`nav ${fr.url()}`);
        });
        page.on('crash', () => log('crash'));
        page.on('pageerror', (e) => log(`pageerror ${e.message}`));
        page.on('console', (m) => {
          if (m.type() === 'error' || m.type() === 'warning' || /vite/i.test(m.text()))
            log(`console.${m.type()} ${m.text().slice(0, 200)}`);
        });
        await page.addInitScript(() => {
          new PerformanceObserver((l) => {
            for (const e of l.getEntries())
              if (e.duration > 500) console.warn(`longtask ${Math.round(e.duration)}ms`);
          }).observe({ type: 'longtask', buffered: true });
        });
        await page.goto('/');
        await page.evaluate(() => document.fonts.ready);
        await page.getByTestId('open-settings').click();
        await expect(page.getByTestId('hub-panel')).toBeVisible();
        await expect(page).toHaveScreenshot(`hub-settings-${size}.png`, OPTIONS);
        await page.keyboard.press('Escape');
        await expect(page.getByTestId('hub-panel')).toHaveCount(0);

        await openPlay(page);
        await page.getByRole('button', { name: 'Місця −' }).click();
        await page.getByRole('button', { name: 'Місця −' }).click();
        await page.getByRole('button', { name: 'Створити кімнату' }).click();
        await page.getByRole('button', { name: 'Старт' }).click();
        await page.addStyleTag({ content: STYLE });
        await expect(page.getByTestId('role-pick')).toBeVisible({ timeout: 20_000 });
        await expect(page.locator('.role-pick .role-portrait').first()).toBeVisible();
        await picturesLoaded(page);
        await expect(page).toHaveScreenshot(`role-pick-${size}.png`, OPTIONS);
        await page.locator('.role-card').first().click();
        const match = page.getByTestId('match');

        const roll = page.getByRole('button', { name: 'Кинути', exact: true });
        await expect(roll).toBeVisible({ timeout: 20_000 });
        await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
        await steady(page);
        await expect(page).toHaveScreenshot(`roll-${size}.png`, OPTIONS);

        await roll.click();
        await expect(page.getByRole('button', { name: /^Купити за / })).toBeVisible();
        await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
        await steady(page);
        log('buy screenshot');
        await expect(page).toHaveScreenshot(`buy-${size}.png`, OPTIONS);

        await page.getByRole('button', { name: 'На аукціон' }).click();
        await expect(
          page.getByTestId('auction').getByRole('heading', { name: 'Аукціон' }),
        ).toBeVisible();
        // A bot bids 2 s after the auction opens (D133): a loaded runner gets here before or after it. The baseline is the
        // state after that opening bid, which then waits for the host.
        await expect(page.getByTestId('auction-high')).toHaveText(/^Ставка 35, /, SETTLED);
        await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
        await steady(page);
        log('auction screenshot');
        await expect(page).toHaveScreenshot(`auction-${size}.png`, OPTIONS);
        log('auction done');
      } finally {
        await context.close();
      }
    });
}
