/**
 * Backlog A03 (scenario audit r6 group 7 L2, spec §25 З419): on a phone at 200 % what each option of a choice card does
 * («Заплатиш банку 60», «Пропускаєш наступний хід») ran one word past its half-width column into the other
 * («ЗаплатишПропускає…») and was cut at the card's edge. The e2e server brings card 5 (POST /e2e/choice-pay,
 * `e2e-main.ts`). The audit's case runs on every PR; the rest nightly (`@matrix`).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

const HOOK = 'http://127.0.0.1:3578/e2e/choice-pay';
const CASES = [
  { width: 360, height: 640, scale: 200, gate: true },
  { width: 390, height: 844, scale: 200, gate: false },
  { width: 360, height: 640, scale: 150, gate: false },
] as const;

for (const { width, height, scale, gate } of CASES) {
  test(`${width}×${height} at ${scale} %: each option's note keeps to its own column${gate ? '' : ' @matrix'}`, async ({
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
      const notes = page.locator('.event-card.choice .choice-option > .hint');
      await expect(notes).toHaveCount(2, SETTLED);
      await expect(notes.nth(1)).toContainText('Пропускаєш');
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      // Every line of each note (its words, not its box) inside its own column and inside the card.
      await expect
        .poll(() =>
          page.evaluate(() => {
            const card = document.querySelector('.event-card.choice')?.getBoundingClientRect();
            const els = [...document.querySelectorAll('.event-card.choice .choice-option > .hint')];
            if (card === undefined || els.length !== 2) return 'no card or notes';
            const lines = els.map((e) => {
              const r = document.createRange();
              r.selectNodeContents(e);
              return [...r.getClientRects()].filter((x) => x.width > 0);
            });
            const firstRight = Math.max(...(lines[0] ?? []).map((x) => x.right));
            const secondLeft = Math.min(...(lines[1] ?? []).map((x) => x.left));
            const secondRight = Math.max(...(lines[1] ?? []).map((x) => x.right));
            if (firstRight > secondLeft)
              return `the first note runs to ${Math.round(firstRight)}, the second starts at ${Math.round(secondLeft)}`;
            if (secondRight > card.right)
              return `the second note runs to ${Math.round(secondRight)}, past the card's ${Math.round(card.right)}`;
            return 'apart';
          }),
        )
        .toBe('apart');
    } finally {
      await context.close();
    }
  });
}
