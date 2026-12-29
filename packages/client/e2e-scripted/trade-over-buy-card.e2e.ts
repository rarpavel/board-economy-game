/**
 * Spec §25 З780: a trade draft opened while the own buy card waits in the side panel's foot. On a low window the card took
 * 393 of the panel's 608 px and the draft was left 147: its title and its foot. Now the card keeps its name, the ring
 * and both buttons there, and «Хід» still shows it whole. The smallest desktop window runs on every PR, the rest
 * nightly (`@matrix`).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

const CASES = [
  { width: 1024, height: 640, scale: 100, gate: true },
  { width: 1024, height: 640, scale: 150, gate: false },
  { width: 1366, height: 650, scale: 200, gate: false },
] as const;

for (const { width, height, scale, gate } of CASES) {
  test(`${width}×${height} at ${scale} %: a trade draft has room over the buy card${gate ? '' : ' @matrix'}`, async ({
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
      const card = page.getByTestId('buy-card');
      const rents = card.getByRole('list', { name: 'Рента' });
      await expect(rents).toBeVisible(SETTLED);

      await page.getByRole('tab', { name: 'Обмін' }).click();
      const draft = page.getByTestId('trade-draft');
      await expect(draft).toBeVisible();
      await expect(rents).toBeHidden();
      await expect(async () => {
        const m = await draft.evaluate((d) => {
          const box = (el: Element | null | undefined): DOMRect =>
            el?.getBoundingClientRect() ?? new DOMRect();
          const panel = d.closest('.match-area--panel');
          const bar = panel?.querySelector(':scope > .action-bar');
          const buttons = [...(bar?.querySelectorAll('.card-actions button') ?? [])];
          return {
            // What is left for «З ким», the money and the holdings between the draft's title and its foot.
            room: box(d.querySelector('.foot')).top - box(d.querySelector('.rib')).bottom,
            close: box(d.querySelector('.rib button')).height,
            buttons: buttons.map((b) => box(b).height),
            cut: buttons.filter(
              (b) => b.scrollWidth > b.clientWidth || box(b).bottom > box(panel).bottom,
            ).length,
          };
        });
        expect(m.room, 'room for the terms').toBeGreaterThan(120);
        expect(m.close, '«✕» of the draft').toBeGreaterThanOrEqual(43.5);
        expect(m.buttons).toHaveLength(2);
        for (const h of m.buttons) expect(h, 'a button of the card').toBeGreaterThanOrEqual(43.5);
        expect(m.cut, 'cut buttons').toBe(0);
      }).toPass(SETTLED);

      await page.getByRole('tab', { name: 'Хід' }).click();
      await expect(rents).toBeVisible();
    } finally {
      await context.close();
    }
  });
}
