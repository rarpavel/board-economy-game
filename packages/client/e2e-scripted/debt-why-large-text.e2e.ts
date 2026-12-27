/**
 * Backlog A04 (scenario audit r6 group 7 L4, spec §25 З419): at 200 % on a phone the own debt's reason («Рента за «…»
 * Боту 2») took four lines and the bottom row (the shortfall, «Сплатити», the next step) covered all but the first.
 * The e2e server brings the debt (POST /e2e/debt, `e2e-main.ts`). The audit's case runs on every PR; the rest nightly
 * (`@matrix`).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { blocked } from './inView.ts';
import { SETTLED } from './settled.ts';

const HOOK = 'http://127.0.0.1:3578/e2e/debt';
const CASES = [
  { width: 360, height: 640, scale: 200, gate: true },
  { width: 360, height: 780, scale: 200, gate: false },
  { width: 390, height: 844, scale: 200, gate: false },
  { width: 360, height: 640, scale: 150, gate: false },
] as const;

for (const { width, height, scale, gate } of CASES) {
  test(`${width}×${height} at ${scale} %: the own debt's reason is whole in view${gate ? '' : ' @matrix'}`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: true,
      hasTouch: true,
    });
    try {
      await context.addInitScript((v) => localStorage.setItem('rl.textScale', v), String(scale));
      const page = await context.newPage();
      await page.goto('/');
      await openPlay(page);
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await page.getByRole('button', { name: 'Старт' }).click();
      await page.locator('.role-card').first().click(SETTLED);
      await expect(page.getByTestId('match')).toHaveAttribute('data-seat', '0', SETTLED);
      const roll = page.getByRole('button', { name: 'Кинути', exact: true }).first();
      await expect(roll).toBeVisible(SETTLED);
      const matchId = await page.evaluate(() => {
        const raw =
          sessionStorage.getItem('rollisle.seat') ?? localStorage.getItem('rollisle.seat');
        return raw === null ? null : (JSON.parse(raw) as { matchId: string }).matchId;
      });
      expect(matchId, 'the match id').not.toBeNull();
      const res = await page.request.post(HOOK, { data: matchId ?? '' });
      expect(await res.text()).toBe('ok');
      await roll.click(SETTLED);
      await expect(page.getByTestId('debt-why')).toBeVisible(SETTLED);
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      // A toast waits while the pointer is on it, and the test's mouse stays where the last tap was.
      await page.mouse.move(0, 0);
      await expect
        .poll(() => blocked(page, ['[data-testid=debt-why]']), {
          message: `${width}×${height} at ${scale} %`,
        })
        .toEqual([]);
    } finally {
      await context.close();
    }
  });
}
