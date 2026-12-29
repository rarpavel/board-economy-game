/** The page a person opens on a real phone (docs/release/phone-check.md) runs to its report; the numbers here mean nothing. */
import { expect, test } from '@playwright/test';

test('the phone check runs the board and gives a report to copy', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  try {
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/phone-check/index.html?seconds=2');
    await page.getByLabel('Модель телефону').fill('Test phone');
    await page.getByRole('button', { name: 'Почати перевірку' }).click();
    await expect(page.getByRole('button', { name: 'Почати перевірку' })).toBeHidden();
    const report = page.getByTestId('report');
    await expect(report).toContainText('Плавність:', { timeout: 60_000 });
    await expect(report).toContainText('Телефон: Test phone');
    await expect(report).toContainText('(WebSocket): так');
    // The pack was there: a grey board would say «не визначено».
    await expect(report).not.toContainText('не визначено');
    await expect(report).toContainText('Перший кадр поля:');
    await page.getByRole('button', { name: 'Скопіювати результат' }).click();
    await expect(page.getByTestId('status')).toHaveText('Скопійовано.');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      await report.textContent(),
    );
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
