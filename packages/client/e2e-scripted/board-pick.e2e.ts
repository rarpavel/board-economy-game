/**
 * The island board (artboards B01, M15): a tap on a cell picks it and shows its card with the skin's name; on a phone,
 * where a cell is smaller than a finger, the magnifier opens too; a wide screen shows the names along the shore and
 * no magnifier. A second tap on the cell or Esc puts the card away.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

interface Hooks {
  cellOnPage: (cell: number) => { x: number; y: number } | null;
  magnified: () => boolean;
  selectedCell: () => number | null;
}
const hooks = (page: Page, call: string): Promise<unknown> =>
  page.evaluate(
    (c) =>
      (new Function('h', `return h.${c}`) as (h: Hooks) => unknown)(
        (window as unknown as { __rollisleBoard: Hooks }).__rollisleBoard,
      ),
    call,
  );

async function startMatch(page: Page): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle');
}

for (const [width, height, phone] of [
  [360, 640, true],
  [1280, 800, false],
] as const) {
  test(`${width}×${height}: a tap on cell 9 shows its card${phone ? ' and the magnifier' : ''}`, async ({
    browser,
  }) => {
    test.setTimeout(60_000);
    const context = await browser.newContext({ viewport: { width, height } });
    try {
      const page = await context.newPage();
      await startMatch(page);
      const card = page.getByTestId('cell-card');
      await expect(card).toHaveCount(0);
      // The pack's names arrive with the skin: the card of cell 9 carries «Під брамою» (texts-v1 §5.2).
      const at = (await hooks(page, 'cellOnPage(9)')) as { x: number; y: number };
      await page.mouse.click(at.x, at.y);
      await expect(card).toBeVisible();
      await expect(card.getByRole('heading')).toContainText('Під брамою');
      await expect(card).toContainText('№ 9');
      expect(await hooks(page, 'selectedCell()')).toBe(9);
      expect(await hooks(page, 'magnified()')).toBe(phone);

      // The same cell again puts the card away.
      await page.mouse.click(at.x, at.y);
      await expect(card).toHaveCount(0);
      expect(await hooks(page, 'magnified()')).toBe(false);

      // Another cell, then Esc.
      const other = (await hooks(page, 'cellOnPage(16)')) as { x: number; y: number };
      await page.mouse.click(other.x, other.y);
      await expect(card.getByRole('heading')).toContainText('Ярмарок');
      await page.keyboard.press('Escape');
      await expect(card).toHaveCount(0);
      expect(await hooks(page, 'selectedCell()')).toBeNull();
    } finally {
      await context.close();
    }
  });
}
