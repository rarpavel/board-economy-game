/** З1041: a refused code in the room field also says where a friend code goes, inside a small phone's screen. */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

test('360×640: a code of no room points to «Друзі» as well', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('textbox', { name: 'Код кімнати' }).fill('RQ7RQ7');
  await page.getByRole('button', { name: 'Зайти', exact: true }).click();
  await expect(page.getByTestId('notice')).toHaveText(/^Кімнати з таким кодом немає/);
  const hint = page.getByTestId('notice-friend-code');
  await expect(hint).toHaveText('Якщо це код друга, введи його в «Друзях»');
  await expect(hint).toBeInViewport({ ratio: 1 });
});
