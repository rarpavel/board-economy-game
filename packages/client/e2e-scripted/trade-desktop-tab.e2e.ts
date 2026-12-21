/**
 * Round 2 audit u2 L8: on desktop the «Обмін» tab at rest offers a draft to each opponent, not one lone button in an
 * empty panel. A press opens the draft to that player.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

test('1440×900: the «Обмін» tab lists a draft per opponent', async ({ browser }) => {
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
    const partners = page.getByRole('group', { name: 'З ким' });
    await expect(partners.getByRole('button')).toHaveCount(2);
    const second = partners.getByRole('button').nth(1);
    const label = (await second.textContent()) ?? '';
    await second.click();
    const draft = page.getByTestId('trade-draft');
    await expect(draft).toBeVisible();
    await expect(draft).toContainText(label);
  } finally {
    await context.close();
  }
});

test('390×844: the phone frame keeps the row out of the dock', async ({ browser }) => {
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
    await expect(page.getByRole('group', { name: 'З ким' })).toBeHidden();
  } finally {
    await context.close();
  }
});
