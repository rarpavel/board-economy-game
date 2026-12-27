/**
 * Backlog A11 (UI re-audit r7 L7, spec §25 З420): on 360×640 with the round's event and the last round's banner, a buy
 * card short of cash ran over the dock's icons. The e2e server sets that turn up (POST /e2e/last-short, `e2e-main.ts`):
 * the card ends above the slots, or the slots step aside. The audit's phone runs on every PR; the rest nightly.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

const HOOK = 'http://127.0.0.1:3578/e2e/last-short';
const CASES = [
  { width: 360, height: 640, scale: 100, gate: true },
  { width: 360, height: 640, scale: 130, gate: false },
  { width: 390, height: 844, scale: 100, gate: false },
] as const;

for (const { width, height, scale, gate } of CASES) {
  test(`${width}×${height} at ${scale} %: a buy card short of cash in the last round stays off the dock's icons${gate ? '' : ' @matrix'}`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ viewport: { width, height } });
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
      await expect(page.getByText('Останній раунд', { exact: false }).first()).toBeVisible(SETTLED);
      await roll.click(SETTLED);
      const card = page.locator('.action-bar > .buy-card');
      await expect(card.getByRole('button', { name: /^Бракує / })).toBeVisible(SETTLED);
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      const over = await page.evaluate(() => {
        const c = document.querySelector('.action-bar > .buy-card')?.getBoundingClientRect();
        if (c === undefined) return ['no card'];
        return [...document.querySelectorAll('.match-dock .rl2-slot')]
          .map((s) => s.getBoundingClientRect())
          .filter((r) => r.height > 0 && r.top < c.bottom - 1)
          .map(
            (r) => `slot at ${Math.round(r.top)} under the card's bottom ${Math.round(c.bottom)}`,
          );
      });
      expect(over).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
