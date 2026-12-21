/**
 * Issues 103, 105, 107 (WCAG 1.4.10): the results screen (M13) in every layout: after «Здатися» in a match against one bot, at phone portrait 100/200 %,
 * 320 px, phone landscape, tablet and desktop the screen has no horizontal scroll, no clipped button or heading,
 * and «Реванш» can be reached. The six-column table scrolls in its own box on a phone, never the page.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

async function check(page: Page, where: string): Promise<void> {
  const r = await page.evaluate(() => {
    const se = document.documentElement;
    const shown = (e: Element): boolean =>
      (e as HTMLElement).offsetParent !== null &&
      getComputedStyle(e).clipPath === 'none' &&
      // The «План» layer's cell buttons sit over the canvas cells and speak to the screen reader only.
      e.closest('.plan') === null &&
      e.getBoundingClientRect().width > 2;
    const clipped = [...document.querySelectorAll('button, h1, h2, h3')]
      .filter(
        (e) =>
          shown(e) && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1),
      )
      .map(
        (e) =>
          `${e.tagName}.${(e as HTMLElement).className} ${(e.textContent ?? '').trim().slice(0, 30)}`,
      );
    const wide = [...document.querySelectorAll('body *')]
      .filter((e) => e.closest('.results-table') === null)
      .filter((e) => e.getBoundingClientRect().right > se.clientWidth + 1)
      .slice(0, 3)
      .map(
        (e) =>
          `${e.tagName}.${(e as HTMLElement).className}:${Math.round(e.getBoundingClientRect().right)}`,
      );
    return { hscroll: se.scrollWidth - se.clientWidth, clipped, wide };
  });
  expect(r.hscroll, `${where}: horizontal scroll ${r.wide.join(' ')}`).toBeLessThanOrEqual(0);
  expect(r.clipped, `${where}: clipped text`).toEqual([]);
}

const sizes: { width: number; height: number; scale: string }[] = [
  { width: 360, height: 640, scale: '100' },
  { width: 360, height: 640, scale: '200' },
  { width: 320, height: 568, scale: '100' },
  { width: 844, height: 390, scale: '100' },
  { width: 768, height: 1024, scale: '100' },
  { width: 1280, height: 720, scale: '100' },
];

for (const s of sizes) {
  test(`results at ${s.width}×${s.height}, ${s.scale} %: nothing clipped, «Реванш» reachable`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: { width: s.width, height: s.height } });
    await context.addInitScript((v) => localStorage.setItem('rl.textScale', v), s.scale);
    try {
      const page = await context.newPage();
      await page.goto('/');
      await openPlay(page);
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await page.getByRole('button', { name: 'Старт' }).click();
      await page.locator('.role-card').first().click({ timeout: 20_000 });
      await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
        timeout: 20_000,
      });
      // On a phone «Здатися» is in the collapsed sheet.
      const handle = page.getByRole('button', { name: /Майно і налаштування$/ });
      if ((await handle.count()) > 0 && (await handle.getAttribute('aria-expanded')) === 'false') {
        await handle.click();
      }
      // UI redesign M2: on a phone held upright «Здатися» is in the HUD menu and asks in a modal.
      const menu = page.getByTestId('menu-open');
      if ((await menu.count()) > 0) {
        await menu.click();
        await page
          .getByTestId('match-menu')
          .getByRole('button', { name: 'Здатися', exact: true })
          .click();
        await page.getByTestId('match-confirm-confirm').click();
      } else {
        await page.getByRole('button', { name: 'Здатися', exact: true }).click();
        await page.locator('.consequence').getByRole('button', { name: 'Здатися' }).click();
      }
      const results = page.getByTestId('results');
      await expect(results).toBeVisible({ timeout: 20_000 });
      await page.evaluate(() => document.fonts.ready);
      await check(page, 'results');
      const rematch = page.getByTestId('rematch');
      await rematch.scrollIntoViewIfNeeded();
      await expect(rematch).toBeInViewport();
      if (s.width < 400) {
        const box = page.locator('.results-table');
        expect(await box.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
        await box.focus();
        await expect(box).toBeFocused();
      }
    } finally {
      await context.close();
    }
  });
}
