/** Spec §25 З671 (D931): the room's link is copied where the Clipboard API is refused, as in the Android app. */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('a refused Clipboard API: «Копіювати» in the room still copies the link', async ({
  browser,
}) => {
  const context = await browser.newContext({ locale: 'uk-UA' });
  try {
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: () => Promise.reject(new DOMException('no', 'NotAllowedError')) },
      });
      Object.defineProperty(navigator, 'share', { value: undefined });
      document.addEventListener('copy', (e) => {
        document.documentElement.dataset['copied'] = (e.target as HTMLTextAreaElement).value;
      });
    });
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    const code = ((await page.getByTestId('room-code').textContent()) ?? '').trim();
    await page.getByTestId('room-copy').click();
    await expect(page.locator('html')).toHaveAttribute('data-copied', new RegExp(`${code}$`));
    await expect(page.getByTestId('room-copy')).toHaveText('Скопійовано');
    await expect(page.locator('textarea')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
