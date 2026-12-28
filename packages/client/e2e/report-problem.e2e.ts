/**
 * Spec §25 З670 (D930): «Повідомити про проблему» in Settings and in the match menu. The letter names the match, and
 * the text to copy fits a small phone, also where the page may not use the Clipboard API (the Android app's WebView).
 */
import { expect, test, type Page } from '@playwright/test';
import { openMenu } from './matchMenu.ts';
import { openPlay } from './hub.ts';

async function letter(page: Page): Promise<string> {
  const href = await page.getByTestId('report-problem').getAttribute('href');
  return new URL(href ?? '').searchParams.get('body') ?? '';
}

test('360×640: the letter names the match; the text is copied without the Clipboard API', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    locale: 'uk-UA',
  });
  try {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: () => Promise.reject(new DOMException('no', 'NotAllowedError')) },
      });
      document.addEventListener('copy', () => {
        document.documentElement.dataset['copied'] = String(document.getSelection());
      });
      // The test's browser has no mail app to open.
      document.addEventListener('click', (e) => {
        if ((e.target as Element).closest('a[href^="mailto:"]') !== null) e.preventDefault();
      });
    });
    const page = await context.newPage();
    await page.goto('/');
    await page.getByTestId('open-settings').click();
    expect(await letter(page)).not.toContain('Партія');
    await page.getByTestId('report-problem').click();
    await expect(page.getByTestId('report-copy-text')).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: test.info().outputPath('settings.png') });
    await page.keyboard.press('Escape');

    await openPlay(page);
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click({ timeout: 20_000 });
    await openMenu(page);
    const matchId = await page.evaluate(
      () =>
        (JSON.parse(sessionStorage.getItem('rollisle.seat') ?? '{}') as { matchId?: string })
          .matchId,
    );
    expect(matchId).toBeTruthy();
    expect(await letter(page)).toContain(`Партія: ${matchId}`);
    await page.getByTestId('report-problem').click();
    const text = page.getByTestId('report-text');
    await expect(text).toHaveValue(new RegExp(`Партія: ${matchId}`));
    await page.getByTestId('report-copy-text').click();
    await expect(page.getByTestId('report-copy-text')).toHaveText('Скопійовано');
    await expect(page.locator('html')).toHaveAttribute('data-copied', /./);
    const wide = await page
      .getByTestId('match-menu')
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(wide, 'no sideways scroll').toBeLessThanOrEqual(0);
    await page.screenshot({ path: test.info().outputPath('menu.png') });
  } finally {
    await context.close();
  }
});
