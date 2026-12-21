/**
 * #92 part b, UI redesign M1: the match sheet on a phone held upright. The board keeps the screen: the sheet starts
 * closed whatever the height, the dock's «Майно» opens it over the island above the dock, and its ✕ or a second tap of
 * «Майно» closes it. (Before M1 it was a 44 pt row under the board, open from 700 px high.)
 */
import { expect, test, type Browser } from '@playwright/test';
import { openPlay } from './hub.ts';

async function match(browser: Browser, height: number) {
  const context = await browser.newContext({ viewport: { width: 360, height } });
  const page = await context.newPage();
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  return { context, page };
}

for (const height of [560, 760]) {
  test(`360×${height}: closed at first, the dock's «Майно» opens it, ✕ closes it`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const { context, page } = await match(browser, height);
    try {
      const slot = page.getByTestId('dock-property');
      await expect(slot).toHaveAttribute('aria-pressed', 'false');
      const box = await slot.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      const manage = page.getByTestId('match-sheet').getByTestId('manage');
      await expect(manage).toBeHidden();
      await slot.click();
      await expect(slot).toHaveAttribute('aria-pressed', 'true');
      await expect(manage).toBeVisible();
      await expect(manage).toBeInViewport();
      // M2: the settings live in the HUD menu, not in the sheet.
      await expect(page.getByRole('combobox', { name: 'Анімації' })).toHaveCount(0);
      await page.getByTestId('match-sheet').getByRole('button', { name: 'Закрити' }).click();
      await expect(slot).toHaveAttribute('aria-pressed', 'false');
      await expect(manage).toBeHidden();
      // The page never scrolls: the frame is the screen.
      const scroll = await page.evaluate(
        () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
      );
      expect(scroll).toBeLessThanOrEqual(0);
    } finally {
      await context.close();
    }
  });
}

test('360×640: «☰» opens the menu with the settings; «Здатися» asks in a modal first', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const { context, page } = await match(browser, 640);
  try {
    const open = page.getByTestId('menu-open');
    await expect(open).toHaveAccessibleName('Меню');
    expect((await open.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await open.click();
    const menu = page.getByTestId('match-menu');
    await expect(menu.getByRole('combobox', { name: 'Анімації' })).toBeVisible();
    await expect(menu.getByTestId('label-density')).toBeVisible();
    await menu.getByRole('button', { name: 'Здатися', exact: true }).click();
    const ask = page.getByTestId('match-confirm');
    await expect(ask).toContainText('майно піде на аукціон');
    await page.getByTestId('match-confirm-cancel').click();
    await expect(ask).toHaveCount(0);
    await expect(page.getByTestId('results')).toHaveCount(0);
    // The phone's zoom buttons stand in for a pinch.
    await expect(page.getByTestId('zoom-buttons').getByRole('button')).toHaveCount(2);
  } finally {
    await context.close();
  }
});

test('640×360 (phone held sideways, no frame yet): the sheet keeps its 44 pt row', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 640, height: 360 } });
  const page = await context.newPage();
  try {
    await page.goto('/');
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click();
    const handle = page.getByRole('button', { name: /Майно і налаштування$/ });
    await expect(handle).toHaveAttribute('aria-expanded', 'false');
    expect((await handle.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await handle.click();
    await expect(handle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('dock-property')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
