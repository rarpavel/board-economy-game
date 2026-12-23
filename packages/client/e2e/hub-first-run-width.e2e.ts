/**
 * Round 2 audits (u4 C1, u1 H4, u5 H3): the first-run cards on the hub («Є досвід…», «Що тут інакше») stay inside
 * a phone's width, so the page gets no sideways scroll and the tab bar stays on screen.
 */
import { expect, test, type Page } from '@playwright/test';

async function overflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

for (const width of [360, 390, 412]) {
  test(`first-run hub cards fit a ${width} px phone`, async ({ browser }) => {
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      viewport: { width, height: width === 360 ? 640 : 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    try {
      await page.goto('/');
      await page.getByRole('button', { name: 'Українська' }).click();
      await page.getByTestId('birth-month').selectOption('3');
      await page.getByTestId('birth-year').selectOption('2000');
      await page.getByRole('button', { name: 'Далі' }).click();
      await expect(page.getByRole('heading', { name: 'Як тебе звати в грі?' })).toBeVisible();
      await page.getByRole('button', { name: 'Далі' }).click();
      const fork = page.getByTestId('onb-fork');
      await expect(fork).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const box = await fork.boundingBox();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
      // Menus clarity audit r1 H3: with the question on screen both tiles stay above the tab bar.
      const barTop = (await page.locator('.hub-tabbar').boundingBox())?.y ?? 0;
      const code = await page.getByTestId('hub-code').boundingBox();
      expect((code?.y ?? 0) + (code?.height ?? 0)).toBeLessThanOrEqual(barTop);
      await page.getByRole('button', { name: 'Ні, лише коротко: чим ця гра інша' }).click();
      await expect(page.getByTestId('onb-diff')).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    } finally {
      await context.close();
    }
  });
}
