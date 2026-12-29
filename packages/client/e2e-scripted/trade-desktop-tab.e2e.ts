/**
 * Round 2 audit u2 L8, spec §25 З701: on desktop the «Обмін» tab is the draft itself, with the opponent picked in it,
 * not an empty panel with buttons that lead there. Left untouched or cancelled, it leaves nothing behind.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

test('1440×900: the «Обмін» tab opens a draft at once', async ({ browser }) => {
  test.setTimeout(60_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole('tab', { name: 'Обмін' }).click();
    const draft = page.getByTestId('trade-draft');
    await expect(draft).toBeVisible();
    const partners = draft.getByRole('radio');
    await expect(partners).toHaveCount(2);
    await partners.nth(1).check({ force: true });
    await expect(partners.nth(1)).toBeChecked();
    // Untouched, it goes with the tab.
    await page.getByRole('tab', { name: 'Моє майно' }).click();
    await expect(draft).toHaveCount(0);
    // Cancelled, it gives the panel back to the turn.
    await page.getByRole('tab', { name: 'Обмін' }).click();
    await draft.getByRole('button', { name: 'Скасувати' }).click();
    await expect(draft).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'Хід' })).toHaveAttribute('aria-selected', 'true');
  } finally {
    await context.close();
  }
});

test('390×844: the phone opens no draft by itself', async ({ browser }) => {
  test.setTimeout(60_000);
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId('trade-draft')).toHaveCount(0);
    await page.getByRole('button', { name: 'Обмін', exact: true }).click();
    await expect(page.getByTestId('trade-draft')).toBeVisible();
  } finally {
    await context.close();
  }
});
