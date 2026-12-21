/**
 * #89: the animation mode is chosen in the match menu, applies at once, keeps only opacity changes in «Менше руху»
 * (no moving CSS animation on the page) and survives a reload.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';
import { openMenu } from './matchMenu.ts';

/** Transform animations running on the page, sampled every 100 ms over `ms`: the most seen at once. */
async function transformAnimations(page: Page, ms: number): Promise<number> {
  return page.evaluate(async (total) => {
    let most = 0;
    for (let t = 0; t <= total; t += 100) {
      const n = document.getAnimations().filter((a) => {
        const effect = a.effect as KeyframeEffect | null;
        return (effect?.getKeyframes() ?? []).some((k) => 'transform' in k || 'translate' in k);
      }).length;
      most = Math.max(most, n);
      await new Promise((r) => setTimeout(r, 100));
    }
    return most;
  }, ms);
}

for (const mode of ['reduced', 'none'] as const) {
  test(`${mode} from the match menu: no moving animation over a turn, kept after reload`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
      await openPlay(page);
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await page.getByRole('button', { name: 'Старт' }).click();
      await page.locator('.role-card').first().click();

      await openMenu(page);
      const list = page.getByTestId('match-menu').getByRole('combobox', { name: 'Анімації' });
      const label = mode === 'reduced' ? 'Менше руху' : 'Без анімацій';
      await expect(list).toContainText('Як у системі');
      await list.click();
      await page.getByRole('option', { name: label }).click();
      await expect(list).toContainText(label);
      await expect(page.locator('html')).toHaveAttribute('data-motion', mode);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('match-menu')).toBeHidden();

      const roll = page.getByRole('button', { name: 'Кинути', exact: true });
      await roll.click({ timeout: 60_000 });
      // Over the whole roll and move: nothing on the page animates a transform (CSS side of the mode).
      const moving = await transformAnimations(page, 2000);
      expect(moving).toBe(0);

      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-motion', mode);
      expect(await page.evaluate(() => localStorage.getItem('rl.motion'))).toBe(mode);
    } finally {
      await context.close();
    }
  });
}
