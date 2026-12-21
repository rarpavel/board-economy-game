/**
 * Round 2 audits (H12: u1 H9, u4 H4, u2 M7): a phone on its side shows the first-launch steps and the hub without a
 * scroll. Each step's card and its «Далі» fit the window; on the hub «Грати» and both tiles sit above the tab bar, before
 * any card.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

async function scrollHeight(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
}

async function bottom(el: Locator): Promise<number> {
  const box = await el.boundingBox();
  return (box?.y ?? 0) + (box?.height ?? 0);
}

for (const [width, height] of [
  [844, 390],
  [640, 360],
] as const) {
  test(`first launch and the hub fit a ${width}×${height} phone on its side`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      storageState: { cookies: [], origins: [] },
      viewport: { width, height },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    try {
      await page.goto('/');
      await page.getByRole('button', { name: 'Українська' }).click();
      const next = page.getByRole('button', { name: 'Далі' });
      await expect(next).toBeVisible();
      expect(await scrollHeight(page)).toBeLessThanOrEqual(0);
      expect(await bottom(next)).toBeLessThanOrEqual(height);
      await page.getByTestId('birth-month').selectOption('3');
      await page.getByTestId('birth-year').selectOption('2000');
      await next.click();
      await expect(page.getByRole('heading', { name: 'Як тебе звати в грі?' })).toBeVisible();
      expect(await scrollHeight(page)).toBeLessThanOrEqual(0);
      expect(await bottom(next)).toBeLessThanOrEqual(height);

      // The hub of a returning guest: the guest chip and the consent card come after «Грати» and the tiles.
      await page.evaluate(() => localStorage.removeItem('rl.forkPending'));
      await page.reload();
      const play = page.getByTestId('hub-play');
      await expect(play).toBeVisible();
      const barTop = (await page.locator('.hub-tabbar').boundingBox())?.y ?? 0;
      expect(await bottom(play)).toBeLessThanOrEqual(barTop);
      expect(await bottom(page.getByTestId('hub-code'))).toBeLessThanOrEqual(barTop);
    } finally {
      await context.close();
    }
  });
}
