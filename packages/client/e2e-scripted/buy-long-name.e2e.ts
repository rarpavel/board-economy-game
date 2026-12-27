/**
 * Scenario audit r7 group 7 H-2 (spec §25 З417): on a 360×640 phone at 200 % with the round's event line, a buy card
 * whose name breaks into four lines («Карпатська сироварня», «Медоварня «Бортник»») showed only the name and the timer:
 * neither the price nor «Купити» / «Не купувати» without a swipe. The other buy-card checks use short names. The e2e
 * server brings seat 0 to one of the longest (POST /e2e/long-name, `e2e-main.ts`). The audit's case runs on every PR;
 * the rest nightly (`@matrix`).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { expectInView } from './inView.ts';
import { SETTLED } from './settled.ts';

const HOOK = 'http://127.0.0.1:3578/e2e/long-name';
const CASES = [
  { width: 360, height: 640, scale: 200, gate: true },
  { width: 360, height: 640, scale: 190, gate: false },
  { width: 360, height: 640, scale: 150, gate: false },
  { width: 360, height: 780, scale: 200, gate: false },
  { width: 390, height: 844, scale: 200, gate: false },
] as const;

for (const { width, height, scale, gate } of CASES) {
  test(`${width}×${height} at ${scale} %: a buy card with a four-line name keeps its price and buttons in view${gate ? '' : ' @matrix'}`, async ({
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
      await expect(page.getByRole('button', { name: 'Кинути', exact: true }).first()).toBeVisible(
        SETTLED,
      );
      const matchId = await page.evaluate(() => {
        const raw =
          sessionStorage.getItem('rollisle.seat') ?? localStorage.getItem('rollisle.seat');
        return raw === null ? null : (JSON.parse(raw) as { matchId: string }).matchId;
      });
      expect(matchId, 'the match id').not.toBeNull();
      const res = await page.request.post(HOOK, { data: matchId ?? '' });
      expect(await res.text()).toBe('ok');
      await page.getByRole('button', { name: 'Кинути', exact: true }).first().click(SETTLED);
      await expect(page.locator('.buy-card .rib h3')).toContainText('Бортник', SETTLED);
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      // A toast waits while the pointer is on it, and the test's mouse stays where the last tap was.
      await page.mouse.move(0, 0);
      await expectInView(page, `${width}×${height} at ${scale} %, buy`, [
        '.buy-card .rib h3',
        '.buy-card .card-actions button',
      ]);
    } finally {
      await context.close();
    }
  });
}
