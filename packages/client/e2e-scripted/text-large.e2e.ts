/**
 * Issue 107 decisions 2–3 (D172, WCAG 1.4.4 and 1.4.10): at 360×640 with «Розмір тексту» 200 % and at 320×568 with
 * 100 % every screen of the path hub → Settings → room → role pick → roll → buy → auction has no horizontal scroll,
 * no clipped button or heading, and the turn's main button in view. The scripted server (rolls 1 + 2) makes it repeatable.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

/**
 * The move after a roll plays for a fixed span of motion time, which grows by at most MAX_FRAME_MS (100 ms) a frame:
 * below 10 fps on a loaded CI runner its wall time passes 5 s (as in safe-area.e2e.ts, #493).
 */
const SETTLED = { timeout: 20_000 };

async function check(page: Page, where: string): Promise<void> {
  const r = await page.evaluate(() => {
    const se = document.scrollingElement;
    if (se === null) return { hscroll: 0, clipped: [] as string[], wide: [] as string[] };
    const shown = (e: Element): boolean =>
      (e as HTMLElement).offsetParent !== null &&
      getComputedStyle(e).clipPath === 'none' &&
      // The «План» layer's cell buttons sit over the canvas cells and speak to the screen reader only.
      e.closest('.plan') === null &&
      e.getBoundingClientRect().width > 2;
    const clipped = [...document.querySelectorAll('button, h1, h2, h3')]
      .filter(
        (e) =>
          shown(e) && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1),
      )
      .map(
        (e) =>
          `${e.tagName}.${(e as HTMLElement).className} ${(e.textContent ?? '').trim().slice(0, 30)}`,
      );
    const wide = [...document.querySelectorAll('body *')]
      .filter((e) => e.getBoundingClientRect().right > se.clientWidth + 1)
      .slice(0, 3)
      .map(
        (e) =>
          `${e.tagName}.${(e as HTMLElement).className}:${Math.round(e.getBoundingClientRect().right)}`,
      );
    return { hscroll: se.scrollWidth - se.clientWidth, clipped, wide };
  });
  expect(r.hscroll, `${where}: horizontal scroll ${r.wide.join(' ')}`).toBeLessThanOrEqual(0);
  expect(r.clipped, `${where}: clipped text`).toEqual([]);
}

for (const [width, height, scale] of [
  [360, 640, 200],
  [320, 568, 100],
] as const) {
  test(`${width}×${height} at ${scale} %: no horizontal scroll, nothing clipped`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: { width, height } });
    await context.addInitScript((v) => localStorage.setItem('rl.textScale', v), String(scale));
    try {
      const page = await context.newPage();
      await page.goto('/');
      await page.evaluate(() => document.fonts.ready);
      await check(page, 'hub');
      await page.getByTestId('open-settings').click();
      await expect(page.getByRole('slider', { name: 'Розмір тексту' })).toHaveAttribute(
        'aria-valuetext',
        `${scale}%`,
      );
      await check(page, 'settings');
      await page.keyboard.press('Escape');

      await openPlay(page);
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await expect(page.getByRole('button', { name: 'Старт' })).toBeVisible();
      await check(page, 'room');
      await page.getByRole('button', { name: 'Старт' }).click();
      await expect(page.locator('.role-card').first()).toBeVisible({ timeout: 20_000 });
      await check(page, 'role pick');
      await page.locator('.role-card').first().click();

      const match = page.getByTestId('match');
      const roll = page.getByRole('button', { name: 'Кинути', exact: true });
      await expect(roll).toBeInViewport({ timeout: 20_000 });
      await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
      await check(page, 'roll');

      await roll.click();
      const buy = page.getByRole('button', { name: /^Купити за / });
      await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
      await expect(buy).toBeInViewport();
      await check(page, 'buy');

      await page.getByRole('button', { name: 'На аукціон' }).click();
      await expect(
        page.getByTestId('auction').getByRole('heading', { name: 'Аукціон' }),
      ).toBeVisible();
      await expect(match).toHaveAttribute('data-motion', 'idle', SETTLED);
      await expect(page.getByRole('button', { name: 'Пас' })).toBeInViewport();
      await check(page, 'auction');
    } finally {
      await context.close();
    }
  });
}
