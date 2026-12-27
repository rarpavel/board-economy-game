/**
 * Scenario audit r6 group 7 L-5: on a phone held sideways the toast stack over the results took `left: 50%` from the
 * results rule and kept the side column's `right`, so a toast became a 24 px column of letters over the rewards. The
 * stack is centred over the results with the toast's own width. The test adds a toast to the stack, as the match does.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

for (const size of [
  { width: 640, height: 360 },
  { width: 844, height: 390 },
]) {
  test(`${size.width}×${size.height}: a toast over the results keeps its width`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: size, isMobile: true, hasTouch: true });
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
      await page.getByTestId('menu-open').click();
      await page
        .getByTestId('match-menu')
        .getByRole('button', { name: 'Здатися', exact: true })
        .click();
      await page.getByTestId('match-confirm-confirm').click();
      await expect(page.getByTestId('results')).toBeVisible({ timeout: 20_000 });
      const box = await page.evaluate(() => {
        const stack = document.querySelector('.rl-toasts');
        if (stack === null) throw new Error('no toast stack');
        const toast = document.createElement('li');
        toast.className = 'rl-toastx info';
        toast.textContent = 'Партію завершено';
        stack.append(toast);
        const r = toast.getBoundingClientRect();
        return { toast: r.width, left: r.left, right: r.right };
      });
      expect(box.toast, 'the toast is not a column of letters').toBeGreaterThan(120);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(size.width);
    } finally {
      await context.close();
    }
  });
}
