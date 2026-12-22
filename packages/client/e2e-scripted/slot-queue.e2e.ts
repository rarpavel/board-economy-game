/**
 * Round 2 H6: on a phone the card slot shows one card. A trade draft opened over the buy card waits behind nothing and
 * the buy card waits behind it: the dock stays on screen, «1 з 2 · Далі в черзі» turns back to «Купити». An open sheet
 * keeps the cards out of view instead of half under it; «Обмін» closes the sheet.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

async function toBuyCard(page: Page): Promise<void> {
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Кинути', exact: true }).click({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: /^Купити за / })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);
}

for (const viewport of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  // Held sideways (≤ 600 px high) the slot row steps aside while the buy card is up (D207): no «Обмін» to tap then.
]) {
  test(`one card in the slot at a time, ${viewport.width}×${viewport.height}`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport, hasTouch: true });
    try {
      const page = await context.newPage();
      await toBuyCard(page);
      const buy = page.getByRole('button', { name: /^Купити за / });
      const queue = page.getByTestId('slot-queue');
      await expect(queue).toHaveCount(0);

      await page.getByTestId('dock-trade').click();
      const draft = page.getByTestId('trade-draft');
      await expect(draft).toBeVisible();
      await expect(buy).toBeHidden();
      await expect(queue).toBeVisible();
      await expect(queue).toContainText('2 з 2');
      // The dock keeps its place on screen. Re-audit r4 (u1 M2, u2 M2): up to 700 px high the draft takes the slot
      // row's place instead (its ✕ brings it back); the row must not be pushed off the screen either way.
      if (viewport.height > 700) await expect(page.getByTestId('dock-journal')).toBeInViewport();
      else await expect(page.getByTestId('dock-journal')).toBeHidden();
      await expect(page.locator('.match-dock')).toBeInViewport();

      await page.getByTestId('slot-queue-next').click();
      await expect(buy).toBeVisible();
      await expect(buy).toBeInViewport();
      await expect(draft).toBeHidden();
      await expect(queue).toContainText('1 з 2');

      // Back to the draft and cancel it: the buy card is alone again, no queue row.
      await page.getByTestId('slot-queue-next').click();
      await draft.getByRole('button', { name: 'Скасувати' }).click();
      await expect(buy).toBeVisible();
      await expect(queue).toHaveCount(0);

      // An open sheet keeps the buy card out of view; closing it brings it back.
      await page.getByTestId('dock-property').click();
      await expect(page.getByTestId('match-sheet')).toBeVisible();
      await expect(buy).toBeHidden();
      await page.getByTestId('dock-property').click();
      await expect(buy).toBeVisible();

      // «Обмін» over an open sheet closes it.
      await page.getByTestId('dock-journal').click();
      await expect(page.getByTestId('match-sheet')).toBeVisible();
      await page.getByTestId('dock-trade').click();
      await expect(page.getByTestId('match-sheet')).toBeHidden();
      await expect(draft).toBeVisible();

      // So does «T» from the keyboard; Enter does not press the buy card waiting behind the draft.
      await draft.getByRole('button', { name: 'Скасувати' }).click();
      await page.getByTestId('dock-journal').click();
      await expect(page.getByTestId('match-sheet')).toBeVisible();
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press('KeyT');
      await expect(page.getByTestId('match-sheet')).toBeHidden();
      await expect(draft).toBeVisible();
      await expect(buy).toBeHidden();
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press('Enter');
      await expect(draft).toBeVisible();
      await expect(page.getByTestId('slot-queue')).toContainText('2 з 2');
    } finally {
      await context.close();
    }
  });
}
