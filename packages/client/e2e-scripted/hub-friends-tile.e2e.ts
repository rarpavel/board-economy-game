/**
 * Scenario audit r2 group 7 M-7. On a phone the hub's «З друзями · Створити кімнату» tile opened the «Грати» sheet on
 * «Проти ботів», with «Створити кімнату» under the sheet's edge. Now it opens the sheet at the room: the «З друзями»
 * heading and «Створити кімнату» are in view without scrolling, and focus starts on that heading.
 */
import { expect, test } from '@playwright/test';

for (const size of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]) {
  test(`${size.width}×${size.height}: the «З друзями» tile opens the sheet at the room`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true });
    try {
      const page = await context.newPage();
      await page.goto('/');
      await page.getByRole('button', { name: 'З друзями Створити кімнату', exact: true }).click();
      const sheet = page.getByTestId('play-sheet');
      await expect(sheet).toBeVisible();
      const friends = sheet.getByTestId('play-friends');
      await expect(friends.getByRole('heading', { name: 'З друзями' })).toBeInViewport({
        ratio: 1,
      });
      await expect(friends.getByRole('button', { name: 'Створити кімнату' })).toBeInViewport({
        ratio: 1,
      });
      await expect(friends.getByRole('heading', { name: 'З друзями' })).toBeFocused();
    } finally {
      await context.close();
    }
  });
}
