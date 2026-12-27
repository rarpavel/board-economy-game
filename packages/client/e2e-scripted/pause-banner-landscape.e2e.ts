/**
 * Scenario audit r7 group 7 M-1 (spec §25 З413): a phone on its side at 200 %, the player has given up and the match
 * is paused. «Чекаємо: …» (З405) added three lines to «Ти поза грою», and «На головну» fell under the bottom edge
 * (844×390: 9 of 81 points, 640×360: 27 of 81). The banner's text is capped on its side, so the way out stays on screen.
 *
 * The scripted dice bring no pause on cue, so the test puts the banner where the match renders it (`.match-banners`),
 * as MatchScreen does for a player out of the match while the room waits. It taps nothing.
 */
import { expect, test } from '@playwright/test';
import { blocked } from './inView.ts';
import { SETTLED } from './settled.ts';

const SCREENS = [
  { width: 640, height: 360 },
  { width: 844, height: 390 },
  { width: 360, height: 640 },
] as const;
const SCALES = [100, 150, 180, 200] as const;

for (const viewport of SCREENS) {
  test(`${viewport.width}×${viewport.height}: «На головну» of a paused match in view at 100–200 %`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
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
      await expect(page.getByRole('button', { name: 'Кинути', exact: true }).first()).toBeVisible({
        timeout: 60_000,
      });
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      await page.evaluate(() => {
        const column = document.querySelector('.match-banners');
        if (column === null) throw new Error('no banner column');
        column.replaceChildren();
        const banner = document.createElement('p');
        banner.className = 'rl-banner hint banner out-banner';
        banner.setAttribute('role', 'status');
        banner.dataset['testid'] = 'out-banner';
        const waits = document.createElement('span');
        waits.className = 'pause-waits';
        waits.textContent = 'Чекаємо: Компас 0007. Партія на паузі до 30 хв';
        const leave = document.createElement('button');
        leave.type = 'button';
        leave.className = 'rl-btn-text';
        leave.dataset['testid'] = 'out-leave';
        leave.textContent = 'На головну';
        banner.append(waits, 'Ти поза грою: дивись до кінця чи виходь ', leave);
        column.append(banner);
      });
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
          .poll(() => blocked(page, ['[data-testid=out-leave]']), {
            message: `«На головну» at ${scale} %`,
          })
          .toEqual([]);
      }
    } finally {
      await context.close();
    }
  });
}
