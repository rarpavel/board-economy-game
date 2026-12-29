/**
 * Spec §25 З702, З703: the side columns of a match on a computer. In others' turn «Хід» says who moves next and shows
 * the cell of the one who moves; with large text the tabs and the players' sums stay whole and pressable. The two
 * tightest cases run on every PR, the rest nightly (`@matrix`).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

const CASES = [
  { width: 1024, height: 640, scale: 200, gate: true },
  { width: 1366, height: 768, scale: 150, gate: true },
  { width: 1024, height: 640, scale: 120, gate: false },
  { width: 1366, height: 650, scale: 200, gate: false },
  { width: 1920, height: 1080, scale: 200, gate: false },
] as const;

for (const { width, height, scale, gate } of CASES) {
  test(`${width}×${height} at ${scale} %: tabs and sums are whole, others' turn says who is next${gate ? '' : ' @matrix'}`, async ({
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
      const roll = page.getByRole('button', { name: 'Кинути', exact: true }).first();
      await expect(roll).toBeVisible(SETTLED);
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);

      const cut = await page.evaluate(() => {
        const out: string[] = [];
        const tabs = [...document.querySelectorAll('.panel-head .rl-tabs-tab')];
        const rows = [...document.querySelectorAll('.players > li')];
        if (tabs.length !== 3 || rows.length !== 4)
          out.push(`${tabs.length} tabs, ${rows.length} rows`);
        for (const tab of tabs) {
          const label = tab.querySelector('.rl-nav-label') ?? tab;
          if (label.scrollWidth > label.clientWidth) out.push(`tab ${label.textContent}`);
          // A zoomed box can come out a hair under 44.
          if (tab.getBoundingClientRect().height < 43.5) out.push(`low tab ${label.textContent}`);
        }
        for (const row of rows) {
          const cash = row.querySelector('[data-testid=cash]');
          if (cash === null) {
            out.push('a row without its sum');
            continue;
          }
          const walker = document.createTreeWalker(cash, NodeFilter.SHOW_TEXT);
          let digits: Text | null = null;
          for (let n = walker.nextNode(); n !== null; n = walker.nextNode())
            if (/\d/.test((n as Text).data)) digits = n as Text;
          if (digits === null) {
            out.push('a sum without digits');
            continue;
          }
          // The longest sum of a long match, five digits.
          const old = digits.data;
          digits.data = '12 940';
          const over = cash.getBoundingClientRect().right - row.getBoundingClientRect().right;
          if (over > 0.5 || cash.scrollWidth > cash.clientWidth) out.push(`sum over by ${over}`);
          digits.data = old;
        }
        return out;
      });
      expect(cut).toEqual([]);

      await roll.click(SETTLED);
      await page.getByRole('button', { name: /^Купити за/ }).click(SETTLED);
      const wait = page.getByTestId('turn-wait');
      await expect(wait).toBeVisible(SETTLED);
      await expect(wait.getByTestId('turn-next')).toHaveText(/^Далі: .+, потім ти$/);
      await expect(wait.getByTestId('turn-place')).toBeVisible();
      await expect(wait.getByTestId('turn-cell')).toBeVisible();
    } finally {
      await context.close();
    }
  });
}
