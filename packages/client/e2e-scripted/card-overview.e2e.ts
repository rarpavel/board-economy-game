/**
 * Round 2 C5: on a phone a decision card no longer hides the island. With the buy card up the overview fits every cell
 * into the strip between the HUD and the card, and «+» / «−» stay clear of the card (or step aside on a short phone).
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

const hooks = (page: Page, call: string): Promise<unknown> =>
  page.evaluate(
    (c) =>
      (new Function('h', `return h.${c}`) as (h: unknown) => unknown)(
        (window as unknown as { __rollisleBoard: unknown }).__rollisleBoard,
      ),
    call,
  );

for (const viewport of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]) {
  test(`${viewport.width}×${viewport.height}: the overview sits above the buy card`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport, hasTouch: true });
    try {
      const page = await context.newPage();
      await page.goto('/');
      await openPlay(page);
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await page.getByRole('button', { name: 'Старт' }).click();
      await page.locator('.role-card').first().click({ timeout: 20_000 });
      await page.getByRole('button', { name: 'Кинути', exact: true }).click({ timeout: 20_000 });
      const card = page.getByTestId('buy-card');
      await expect(card).toBeVisible({ timeout: 20_000 });
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);

      // «−» is clear of the card: a tap on it reaches it.
      const out = page.locator('[data-key="zoomOut"]');
      await expect(out).toBeVisible();
      const onTop = await out.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return at !== null && el.contains(at);
      });
      expect(onTop).toBe(true);

      for (let i = 0; i < 4 && (await hooks(page, 'zoom()')) !== 1; i++) {
        await out.click();
        await page.waitForTimeout(300);
      }
      await expect.poll(() => hooks(page, 'zoom()')).toBe(1);
      const hud = await page.locator('.match-hud').boundingBox();
      if (hud === null) throw new Error('no HUD');
      // The camera eases: poll until every cell centre is between the HUD and the card's top.
      await expect
        .poll(
          async () => {
            const top = (await card.boundingBox())?.y ?? 0;
            const ys: number[] = [];
            for (let c = 0; c < 32; c++) {
              const p = (await hooks(page, `cellOnPage(${c})`)) as { y: number } | null;
              if (p !== null) ys.push(p.y);
            }
            return ys.length > 0 && ys.every((y) => y >= hud.y + hud.height - 4 && y <= top + 4);
          },
          { intervals: [200], timeout: 8_000 },
        )
        .toBe(true);
    } finally {
      await context.close();
    }
  });
}

test('844×390: held sideways the buy card keeps its rents (it does not cover the island)', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Кинути', exact: true }).click({ timeout: 20_000 });
    const card = page.getByTestId('buy-card');
    await expect(card).toBeVisible({ timeout: 20_000 });
    await expect(card.locator('.rl2-tiles')).toBeVisible();
  } finally {
    await context.close();
  }
});
