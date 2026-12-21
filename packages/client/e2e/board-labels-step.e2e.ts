/**
 * Round 2 plan H13 (island audit 1 H1): full names show by the cells' size on the page, camera included. A phone held
 * sideways (25 px cells) showed twenty names over the island because its canvas scale alone looked big.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

interface Hooks {
  readonly cellStep: () => number;
  readonly namesBig: () => boolean;
}

async function read(page: Page): Promise<{ step: number; big: boolean } | null> {
  return page.evaluate(() => {
    const h = (window as unknown as { __rollisleBoard?: Hooks }).__rollisleBoard;
    return h === undefined ? null : { step: h.cellStep(), big: h.namesBig() };
  });
}

for (const { width, height, touch, big } of [
  { width: 844, height: 390, touch: true, big: false },
  { width: 1440, height: 900, touch: false, big: true },
]) {
  test(`${width}×${height}: names ${big ? 'in full' : 'as numbers'} at the overview`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: touch,
      hasTouch: touch,
    });
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click();
    await expect(page.locator('[data-testid="board-slot"] canvas')).toBeVisible({
      timeout: 20_000,
    });
    await expect
      .poll(async () => (await read(page))?.step ?? 0, { timeout: 20_000 })
      .toBeGreaterThan(0);
    await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', {
      timeout: 30_000,
    });
    const now = await read(page);
    expect(now?.big).toBe(big);
    // The rule is the cell's size on the page: small cells never get full names.
    if (!big) expect(now?.step ?? 0).toBeLessThan(40);
    await context.close();
  });
}
