/**
 * #92 part b: the match sheet. On a 360×560 phone it starts collapsed to one 44 pt row (a button with aria-expanded)
 * so the board keeps the room; the row opens it. On a screen ≥700 px high it starts open.
 */
import { expect, test, type Browser } from '@playwright/test';
import { openPlay } from './hub.ts';

async function match(browser: Browser, height: number) {
  const context = await browser.newContext({ viewport: { width: 360, height } });
  const page = await context.newPage();
  await page.goto('/');
  await openPlay(page);
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Місця −' }).click();
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await page.getByRole('button', { name: 'Старт' }).click();
  await page.locator('.role-card').first().click();
  return { context, page };
}

test('collapsed on 360×560, opens from its 44 pt row', async ({ browser }) => {
  test.setTimeout(90_000);
  const { context, page } = await match(browser, 560);
  try {
    const handle = page.getByRole('button', { name: 'Майно і налаштування' });
    await expect(handle).toHaveAttribute('aria-expanded', 'false');
    const box = await handle.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await expect(page.getByRole('combobox', { name: 'Анімації' })).toBeHidden();
    await handle.click();
    await expect(handle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('combobox', { name: 'Анімації' })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('open on a tall screen', async ({ browser }) => {
  test.setTimeout(90_000);
  const { context, page } = await match(browser, 760);
  try {
    await expect(page.getByRole('button', { name: 'Майно і налаштування' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  } finally {
    await context.close();
  }
});
