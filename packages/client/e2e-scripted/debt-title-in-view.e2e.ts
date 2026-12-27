/**
 * Scenario audit r5 group 7 M-6 (spec §25 З373): an own debt says what it is. With the round event at 150–200 % on a
 * 360×640 phone the players' two rows left the debt's sheet 170–195 px and the bottom row covered «Збери …». The card's
 * title is in view and on top on every phone and text size, with the event line and without; debt-in-view checks the
 * way to cover it. The e2e server sets up the debt (POST /e2e/debt, `e2e-main.ts`); `blocked` and `eventLine` are the
 * action-card matrix's (inView.ts).
 */
import { expect, test } from '@playwright/test';
import { blocked, eventLine } from './inView.ts';
import { SETTLED } from './settled.ts';

/** The e2e server's hook port: its game port (playwright.config.ts SCRIPTED_SERVER_PORT) + 1000. */
const HOOK = 'http://127.0.0.1:3578/e2e/debt';
const SCALES = [100, 120, 140, 150, 170, 200] as const;
const PHONES = [
  { width: 360, height: 640 },
  { width: 360, height: 780 },
] as const;

for (const viewport of PHONES) {
  test(`own debt on a ${viewport.width}×${viewport.height} phone: «Збери …» in view at 100–200 %`, async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    const context = await browser.newContext({
      viewport,
      isMobile: true,
      hasTouch: true,
      storageState: { cookies: [], origins: [] },
    });
    try {
      const page = await context.newPage();
      await page.goto('/');
      await page.getByRole('button', { name: 'Українська' }).click();
      await page.getByTestId('birth-month').selectOption('3');
      await page.getByTestId('birth-year').selectOption('2000');
      await page.getByRole('button', { name: 'Далі' }).click();
      await page.getByRole('button', { name: 'Далі' }).click();
      await page.getByRole('button', { name: 'Так, почати навчальну партію' }).click();
      const roll = page.getByRole('button', { name: 'Кинути', exact: true }).first();
      await expect(roll).toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      const matchId = await page.evaluate(
        () =>
          sessionStorage.getItem('rl.firstGameMatch') ?? localStorage.getItem('rl.firstGameMatch'),
      );
      expect(matchId, 'the first game’s match id').not.toBeNull();
      const res = await page.request.post(HOOK, { data: matchId ?? '' });
      expect(await res.text()).toBe('ok');
      await roll.click();
      await expect(page.locator('.debt-card')).toBeVisible(SETTLED);
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      for (const on of [false, true]) {
        await eventLine(page, on);
        for (const scale of SCALES) {
          await page.evaluate((v) => {
            localStorage.setItem('rl.textScale', String(v));
            window.dispatchEvent(new StorageEvent('storage', { key: 'rl.textScale' }));
          }, scale);
          await expect(page.locator('html')).toHaveAttribute(
            'style',
            new RegExp(`--text-scale: ${scale / 100}\\b`),
          );
          await expect
            .poll(() => blocked(page, ['.debt-card > .rib h3']), {
              message: `${on ? 'event line' : 'plain HUD'} at ${scale} %`,
            })
            .toEqual([]);
        }
      }
    } finally {
      await context.close();
    }
  });
}
