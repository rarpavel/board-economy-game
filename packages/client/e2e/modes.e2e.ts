/**
 * #89: the animation mode is chosen in the match menu, applies at once, keeps only opacity changes in «Менше руху»
 * (no moving CSS animation on the page) and survives a reload.
 */
import { expect, test } from '@playwright/test';

test('«Менше руху» from the match menu: no moving animation, kept after reload', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'normal');
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click();

    const list = page.getByRole('combobox', { name: 'Анімації' });
    await expect(list).toHaveValue('system');
    await list.selectOption('reduced');
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');

    const roll = page.getByRole('button', { name: 'Кинути', exact: true });
    await roll.click({ timeout: 60_000 });
    // While the roll plays: nothing on the page animates a transform (CSS side of «Менше руху»).
    const moving = await page.evaluate(
      () =>
        document.getAnimations().filter((a) => {
          const effect = a.effect as KeyframeEffect | null;
          return (effect?.getKeyframes() ?? []).some((k) => 'transform' in k || 'translate' in k);
        }).length,
    );
    expect(moving).toBe(0);

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
    expect(await page.evaluate(() => localStorage.getItem('rl.motion'))).toBe('reduced');
  } finally {
    await context.close();
  }
});
