/** #68: «Без таймерів» in a solo room, and «Пауза в соло» when the tab goes to the background. */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

/** The tab is hidden or shown as a browser does it: `document.hidden` and a `visibilitychange` event. */
async function setHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

test('#68: a solo match without timers pauses in the background and goes on in the foreground', async ({
  browser,
}) => {
  const page = await (await browser.newContext()).newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByTestId('set-notimers').click();
  await expect(page.getByTestId('set-notimers')).toBeChecked();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();

  const card = page.getByTestId('still-there');
  await expect(card).toHaveCount(0);
  await setHidden(page, true);
  // The match stands; the card waits for the player's return.
  await expect(card).toBeVisible();
  await setHidden(page, false);
  await expect(card).toHaveCount(0);

  // «Продовжити?» also ends a pause on its own.
  await setHidden(page, true);
  await expect(card).toBeVisible();
  await card.click();
  await expect(card).toHaveCount(0);
  expect(errors).toEqual([]);
});
