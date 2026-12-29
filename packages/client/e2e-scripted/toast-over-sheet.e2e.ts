/**
 * Spec §25 З637. On a small phone a toast («Рента від …») lay over the tabs, the title and «×» of the open sheet, the
 * trade draft and the menu. Now it stands at the screen's top while one of them is open, and returns under the HUD
 * after. The toast is put into the stack by hand (a real one needs a rent or a fee).
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

/** How far the toast reaches below the top edge of `selector`, px; ≤ 0 = clear of it. */
const overlap = (page: Page, selector: string): Promise<number> =>
  page.evaluate((sel) => {
    const stack = document.querySelector('.rl-toasts');
    const under = document.querySelector(sel);
    if (stack === null || under === null) throw new Error(`no toast stack or ${sel}`);
    const toasts = ['Рента від Бот 3: +6 за «Самоварний ріг»', 'Мандрівник: +20'].map((text) => {
      const li = document.createElement('li');
      li.className = 'rl-toastx info';
      li.style.animation = 'none';
      li.textContent = text;
      stack.append(li);
      return li;
    });
    const bottom = Math.max(...toasts.map((t) => t.getBoundingClientRect().bottom));
    const shown = toasts.some((t) => t.getBoundingClientRect().height > 0);
    toasts.forEach((t) => t.remove());
    if (!shown) throw new Error('no toast on screen');
    return Math.round(bottom - under.getBoundingClientRect().top);
  }, selector);

test('360×640: a toast leaves the top of an open sheet, draft and menu free', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
    const stackTop = (): Promise<number> =>
      page.evaluate(() => document.querySelector('.rl-toasts')?.getBoundingClientRect().top ?? -1);
    const underHud = await stackTop();

    await page.getByRole('button', { name: 'Майно', exact: true }).click();
    await expect(page.getByRole('tab', { name: 'Моє майно' })).toBeVisible();
    await page.waitForTimeout(400);
    expect(await overlap(page, '.match-sheet.framed > .rl-sheet')).toBeLessThanOrEqual(0);
    // The open tab and what is under it do not touch.
    const gap = await page.evaluate(() => {
      const tab = document.querySelector('.match-sheet.framed [role="tab"]');
      const first = document.querySelector('.match-sheet.framed .manage-panel > *');
      if (tab === null || first === null) throw new Error('no tabs or «Моє майно»');
      return first.getBoundingClientRect().top - tab.getBoundingClientRect().bottom;
    });
    expect(gap).toBeGreaterThanOrEqual(6);
    // A connection banner keeps the screen's top: the toast does not cover it.
    const beside = await page.evaluate(() => {
      const banner = document.createElement('p');
      banner.className = 'banner';
      document.querySelector('.screen.match.frame')?.before(banner);
      const top = document.querySelector('.rl-toasts')?.getBoundingClientRect().top ?? -1;
      banner.remove();
      return top;
    });
    expect(beside).toBe(underHud);

    await page.getByRole('button', { name: 'Обмін', exact: true }).click();
    await expect(page.getByTestId('trade-draft')).toBeVisible();
    await page.waitForTimeout(400);
    expect(await overlap(page, '[data-testid="trade-draft"] > .rl2-card')).toBeLessThanOrEqual(0);
    await page.getByTestId('trade-draft').locator('button').first().click();
    await expect(page.getByTestId('trade-draft')).toHaveCount(0);
    await expect.poll(stackTop).toBe(underHud);

    await page.getByTestId('menu-open').click();
    await expect(page.getByTestId('match-menu')).toBeVisible();
    await page.waitForTimeout(400);
    expect(await overlap(page, '.rl-sheetov')).toBeLessThanOrEqual(0);
  } finally {
    await context.close();
  }
});
