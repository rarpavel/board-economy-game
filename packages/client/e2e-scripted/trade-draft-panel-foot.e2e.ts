/**
 * Spec §25 З431 (CI of PR 937): on a laptop at 200 % the desktop panel's trade draft kept «Надіслати» and its reason in a
 * sticky foot 190 px tall in a 422 px panel, over the holdings. From 150 % the foot is no larger than at 125 % and
 * «Надіслати» keeps a 44 px target. The audit's laptop runs on every PR; 1280×600 at 150 % nightly (`@matrix`).
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

const CASES = [
  { width: 1366, height: 650, scale: 200, gate: true },
  { width: 1280, height: 600, scale: 150, gate: false },
] as const;

for (const { width, height, scale, gate } of CASES) {
  test(`${width}×${height} at ${scale} %: the panel's trade draft foot leaves the holdings room${gate ? '' : ' @matrix'}`, async ({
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
      await page.getByRole('tab', { name: 'Обмін' }).click();
      await expect(page.locator('.screen.match.side-grid')).toBeVisible();
      const draft = page.getByTestId('trade-draft');
      await expect(
        draft.getByRole('group', { name: 'Даєш' }).locator('[data-cell]').first(),
      ).toBeVisible(SETTLED);
      // З701: the tab opens the draft at once, while the buy card may still leave the action bar under the panel.
      await expect(async () => {
        const m = await draft.evaluate((d) => {
          const foot = d.querySelector('.rl2-card > .body > .foot')?.getBoundingClientRect();
          const send = d.querySelector('.trade-send')?.getBoundingClientRect();
          const panel = d.closest('.panel-body')?.getBoundingClientRect();
          return { foot: foot?.height ?? 0, send: send?.height ?? 0, panel: panel?.height ?? 0 };
        });
        expect(m.foot, 'the foot is there').toBeGreaterThan(0);
        expect(m.foot, `foot of a ${Math.round(m.panel)} px panel`).toBeLessThan(m.panel * 0.33);
        expect(m.send, '«Надіслати» height').toBeGreaterThanOrEqual(43.5);
      }).toPass(SETTLED);
    } finally {
      await context.close();
    }
  });
}
