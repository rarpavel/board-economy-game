/**
 * Spec §25 З840 (D1080): «Вказано не той вік» in Settings on a small phone. The tests' server has no database, so the
 * code is answered here; the server side is age-code.db.test.ts.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('360×640: the code, the letter and the text to copy fit, without a sideways scroll', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    locale: 'uk-UA',
  });
  try {
    await context.addInitScript(() => {
      // The test's browser has no mail app to open.
      document.addEventListener('click', (e) => {
        if ((e.target as Element).closest('a[href^="mailto:"]') !== null) e.preventDefault();
      });
    });
    // The row needs a player: a room makes one, and a new tab keeps the player without the room.
    const first = await context.newPage();
    await first.goto('/');
    await openPlay(first);
    await first.getByRole('button', { name: 'Створити кімнату' }).click();
    await first.getByRole('button', { name: 'Старт' }).waitFor();
    await first.close();
    const page = await context.newPage();
    await page.route('**/api/account/age-code', (route) =>
      route.fulfill({
        json: { code: 'AGE-ABCDEFGH', expiresAt: '2027-01-05T12:00:00.000Z' },
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      }),
    );
    await page.goto('/');
    await page.getByTestId('open-settings').click();
    await page.getByTestId('wrong-age').click();
    await expect(page.getByTestId('wrong-age-code')).toContainText('AGE-ABCDEFGH');
    await expect(page.getByTestId('wrong-age-mail')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: test.info().outputPath('code.png') });
    await page.getByTestId('wrong-age-mail').click();
    await expect(page.getByTestId('report-text')).toHaveValue(/Код: AGE-ABCDEFGH/);
    await expect(page.getByTestId('report-copy-text')).toBeInViewport({ ratio: 1 });
    const wide = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(wide, 'no sideways scroll').toBeLessThanOrEqual(0);
    await page.screenshot({ path: test.info().outputPath('copy.png') });
  } finally {
    await context.close();
  }
});
