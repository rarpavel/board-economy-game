/**
 * Postponed finding A12 (spec §25 З467): with a level in the basket the foot stopped at the sheet's padding, and a strip
 * of the next row showed under it. Seat 0 gets two full groups from the e2e server (POST /e2e/build).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

const HOOK = 'http://127.0.0.1:3578/e2e/build';

test('360×640: nothing of the rows shows under the basket’s foot; «Будувати» is the lit slot', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click(SETTLED);
    await expect(page.getByTestId('match')).toHaveAttribute('data-seat', '0', SETTLED);
    await expect(page.getByRole('button', { name: 'Кинути', exact: true }).first()).toBeVisible(
      SETTLED,
    );
    const matchId = await page.evaluate(() => {
      const raw = sessionStorage.getItem('rollisle.seat') ?? localStorage.getItem('rollisle.seat');
      return raw === null ? null : (JSON.parse(raw) as { matchId: string }).matchId;
    });
    expect(matchId, 'the match id').not.toBeNull();
    const res = await page.request.post(HOOK, { data: matchId ?? '' });
    expect(await res.text()).toBe('ok');
    const build = page.getByTestId('dock-build');
    await expect(build).not.toHaveAttribute('aria-disabled', 'true', SETTLED);
    await build.click();
    await expect(build).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('dock-property')).not.toHaveAttribute('aria-pressed', 'true');
    await page.locator('.basket .stepper').first().click();
    // The gap in px between the foot and the sheet's edge, while the rows go on under it.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const foot = document.querySelector('.basket-foot')?.getBoundingClientRect();
          const basket = document.querySelector('.basket')?.getBoundingClientRect();
          const sheet = document.querySelector('.match-sheet > .rl-sheet')?.getBoundingClientRect();
          if (foot === undefined || basket === undefined || sheet === undefined) return 'none';
          return {
            gap: Math.round(sheet.bottom - foot.bottom),
            more: basket.bottom > sheet.bottom,
          };
        }),
      )
      .toEqual({ gap: 0, more: true });
    await page.screenshot({ path: test.info().outputPath('basket-360.png') });
  } finally {
    await context.close();
  }
});
