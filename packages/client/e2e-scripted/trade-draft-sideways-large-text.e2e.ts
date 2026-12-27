/**
 * Backlog A33 (scenario audit r7 group 7 L3, spec §25 З419): held sideways at 180–200 % the trade draft's title took
 * four lines and «З ким» a row of cut names («Бот», «Бот», «Бот»); the first property sat 450–540 px down a 344 px
 * column. The title takes at most two lines, the names are whole and the first property is within one column of the top.
 * The audit's phone runs on every PR; the rest nightly (`@matrix`).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

const CASES = [
  { width: 640, height: 360, scale: 200, gate: true },
  { width: 844, height: 390, scale: 200, gate: false },
  { width: 640, height: 360, scale: 180, gate: false },
] as const;

for (const { width, height, scale, gate } of CASES) {
  test(`${width}×${height} at ${scale} %: the trade draft's head leaves room for the properties${gate ? '' : ' @matrix'}`, async ({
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
      await page.getByRole('button', { name: 'Кинути', exact: true }).first().click(SETTLED);
      await page
        .getByRole('button', { name: /^Купити за / })
        .first()
        .click(SETTLED);
      const trade = page.getByRole('button', { name: 'Обмін', exact: true }).first();
      await trade.click(SETTLED);
      const draft = page.getByTestId('trade-draft');
      await expect(draft.locator('.trade-item').first()).toBeVisible(SETTLED);
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
      const m = await draft.evaluate((d) => {
        const h = d.querySelector('h3');
        const lines = (): number => {
          if (h === null) return 0;
          const r = document.createRange();
          r.selectNodeContents(h);
          return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
        };
        const slot = d.closest('.card-slot')?.getBoundingClientRect();
        const item = d.querySelector('.trade-item')?.getBoundingClientRect();
        const cut = [...d.querySelectorAll('[data-testid=trade-to] .rl-seg-item > span')]
          .filter((s) => s.scrollWidth > s.clientWidth + 1)
          .map((s) => s.textContent);
        return {
          titleLines: lines(),
          itemFromTop: slot === undefined || item === undefined ? Infinity : item.top - slot.top,
          column: slot?.height ?? 0,
          cut,
        };
      });
      expect(m.titleLines, 'title lines').toBeLessThanOrEqual(2);
      expect(m.cut, 'player names cut in «З ким»').toEqual([]);
      expect(
        m.itemFromTop,
        `first property from the column top (column ${m.column} px)`,
      ).toBeLessThan(m.column);
    } finally {
      await context.close();
    }
  });
}
