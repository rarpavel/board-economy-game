/**
 * Postponed Lows C22 and A21 (spec §25 З475, З476).
 * - З476 C22: on a 360×640 phone at 100 % «Будувати» showed a row and a half, and with the round's event line the
 *   empty basket's foot covered the first «+». The e2e server gives seat 0 two full groups (POST /e2e/build).
 * - З475 A21: at 200 % on a 390×844 phone the hub's tiles broke words in the middle («друзя/ми», «Створит/и»).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { blocked, eventLine } from './inView.ts';
import { SETTLED } from './settled.ts';

const HOOK = 'http://127.0.0.1:3578/e2e/build';
const FIRST_PLUS = '.basket > .basket-group:first-of-type > li:first-child > .stepper';
const CASES = [{ width: 360, height: 640, scale: 100 }] as const;

for (const { width, height, scale } of CASES) {
  test(`З476 C22: ${width}×${height} at ${scale} %: «Будувати» shows the hint and the first «+», a picked level keeps «−» and «Збудувати» in view`, async ({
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
      const build = page.getByTestId('dock-build');
      await expect(build).not.toHaveAttribute('aria-disabled', 'true', SETTLED);
      // The role's toast may lie over the sheet's top on a phone held upright; it waits while the pointer is on it.
      await page.mouse.move(0, 0);
      await expect(page.getByTestId('toast')).toHaveCount(0, SETTLED);
      // With and without the round's event line in the HUD, put there before the sheet opens, as in play.
      for (const on of [false, true]) {
        await eventLine(page, on);
        const what = `${width}×${height} at ${scale} %${on ? ', event line' : ''}`;
        await build.click();
        await expect(page.locator(FIRST_PLUS)).toBeVisible(SETTLED);
        await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
        await expect
          .poll(() => blocked(page, ['[data-testid=basket-empty]', FIRST_PLUS]), {
            message: `${what}, basket opened`,
          })
          .toEqual([]);
        await page.locator(FIRST_PLUS).click();
        await expect(page.locator(FIRST_PLUS)).toHaveAttribute('aria-pressed', 'true');
        await expect
          .poll(() => blocked(page, [FIRST_PLUS, '.basket-foot button']), {
            message: `${what}, one level picked`,
          })
          .toEqual([]);
        await page.locator(FIRST_PLUS).click();
        await page.locator('.match-sheet .rl-ov-close').click();
        await expect(page.getByTestId('basket')).toBeHidden();
      }
    } finally {
      await context.close();
    }
  });
}

test('З475 A21: at 200 % on a 390×844 phone the hub breaks no word in the middle', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    await context.addInitScript(() => localStorage.setItem('rl.textScale', '200'));
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('.hub-tiles')).toBeVisible(SETTLED);
    const broken = await page.locator('.hub-tiles').evaluate((root) => {
      const out: string[] = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let t = walker.nextNode(); t !== null; t = walker.nextNode()) {
        const s = t.textContent ?? '';
        const re = /[\p{L}\d]+/gu;
        for (let m = re.exec(s); m !== null; m = re.exec(s)) {
          const r = document.createRange();
          r.setStart(t, m.index);
          r.setEnd(t, m.index + m[0].length);
          const tops = new Set(
            [...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top)),
          );
          if (tops.size > 1) out.push(m[0]);
        }
      }
      return out;
    });
    expect(broken).toEqual([]);
  } finally {
    await context.close();
  }
});
