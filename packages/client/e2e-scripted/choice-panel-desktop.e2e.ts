/**
 * Backlog A09 (UI re-audit r7 L5, r9 L6; spec §25 З419): in the desktop side panel the choice card's notes stood under
 * their buttons, «Пропустити» broke mid-word in its 125 px column even at 100 % («Пропустит/и»), and at 1366×650 and
 * 200 % the sticky options lay over the card's own text. The e2e server brings card 5 (POST /e2e/choice-pay,
 * `e2e-main.ts`). The audit's laptop case runs on every PR; the rest nightly (`@matrix`).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { blocked } from './inView.ts';
import { SETTLED } from './settled.ts';

const HOOK = 'http://127.0.0.1:3578/e2e/choice-pay';
const CASES = [
  { width: 1024, height: 640, scale: 100, gate: true },
  { width: 1366, height: 650, scale: 200, gate: false },
  { width: 1280, height: 720, scale: 150, gate: false },
] as const;

for (const { width, height, scale, gate } of CASES) {
  test(`${width}×${height} at ${scale} %: the panel's choice card reads text, notes, then whole-word buttons${gate ? '' : ' @matrix'}`, async ({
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
      await roll.click(SETTLED);
      const card = page.locator('.panel-body .event-card.choice');
      await expect(card.locator('.choice-option > button')).toHaveCount(2, SETTLED);
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      await page.mouse.move(0, 0);
      await expect
        .poll(() => blocked(page, ['.panel-body .event-card.choice .choice-top > p']), {
          message: 'the card text',
        })
        .toEqual([]);
      const layout = await page.evaluate(() => {
        const out: string[] = [];
        for (const o of document.querySelectorAll(
          '.panel-body .event-card.choice .choice-option',
        )) {
          const note = o.querySelector('.hint')?.getBoundingClientRect();
          const button = o.querySelector('button');
          const b = button?.getBoundingClientRect();
          if (note === undefined || button === null || b === undefined) {
            out.push('an option without a note or a button');
            continue;
          }
          if (note.bottom > b.top + 1)
            out.push(`«${button.textContent}»: its note is not above it`);
          // Each word of the label on one line.
          const text = button.firstChild;
          if (text === null || text.nodeType !== Node.TEXT_NODE) continue;
          const s = text.textContent ?? '';
          for (const m of s.matchAll(/\S+/g)) {
            const r = document.createRange();
            r.setStart(text, m.index ?? 0);
            r.setEnd(text, (m.index ?? 0) + m[0].length);
            const tops = new Set([...r.getClientRects()].map((x) => Math.round(x.top)));
            if (tops.size > 1) out.push(`«${m[0]}» breaks across lines`);
          }
        }
        return out;
      });
      expect(layout).toEqual([]);
    } finally {
      await context.close();
    }
  });
}
