/**
 * Backlog A10 (UI re-audit r7 L6, spec §25 З419): in the phone frame the jail card's timer ring stands in its ribbon's
 * corner, and «Карантин документів» ran under it on 360, 390 and 844 px. The first game has no timers, so this is a
 * room with bots; the e2e server puts seat 0 in quarantine (POST /e2e/jail, `e2e-main.ts`). The audit's case runs on
 * every PR; the rest nightly (`@matrix`).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

const HOOK = 'http://127.0.0.1:3578/e2e/jail';
const CASES = [
  { width: 360, height: 640, scale: 100, gate: true },
  { width: 390, height: 844, scale: 100, gate: false },
  { width: 844, height: 390, scale: 100, gate: false },
  { width: 360, height: 640, scale: 150, gate: false },
] as const;

for (const { width, height, scale, gate } of CASES) {
  test(`${width}×${height} at ${scale} %: the jail card's title stays clear of its timer ring${gate ? '' : ' @matrix'}`, async ({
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
      await expect(page.getByTestId('jail-card')).toBeVisible(SETTLED);
      const ring = page.locator('.action-bar > .timer');
      await expect(ring).toBeVisible(SETTLED);
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      // The words of the title (not its box, which may run under the ring empty) against the ring's box.
      await expect
        .poll(() =>
          page.evaluate(() => {
            const h3 = document.querySelector('[data-testid=jail-card] .rib h3');
            const t = document.querySelector('.action-bar > .timer')?.getBoundingClientRect();
            if (h3 === null || t === undefined) return 'no title or no ring';
            const range = document.createRange();
            range.selectNodeContents(h3);
            const hit = [...range.getClientRects()].find(
              (r) =>
                r.width > 0 &&
                r.left < t.right &&
                r.right > t.left &&
                r.top < t.bottom &&
                r.bottom > t.top,
            );
            return hit === undefined
              ? 'clear'
              : `a title line ${Math.round(hit.left)}–${Math.round(hit.right)} meets the ring ${Math.round(t.left)}–${Math.round(t.right)}`;
          }),
        )
        .toBe('clear');
    } finally {
      await context.close();
    }
  });
}
