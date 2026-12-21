/**
 * Round 2 re-audit H8: from 768 px a hub screen opens as a panel, but the rail (desktop) or the tab bar (tablet) stays
 * live beside it, so another destination is one tap away; on a tablet the panel ends above the bar.
 */
import { expect, test } from '@playwright/test';

test('desktop: the rail switches destinations while a panel is open', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByTestId('open-skins').click();
  await expect(page.getByRole('dialog', { name: 'Скіни' })).toBeVisible();
  await page.getByTestId('open-profile').click();
  await expect(page.getByRole('dialog', { name: 'Профіль' })).toBeVisible();
  await expect(page.getByTestId('hub-panel')).toHaveCount(1);
  // From «Налаштування» straight to a destination.
  await page.getByTestId('open-settings').click();
  await expect(page.getByRole('dialog', { name: 'Налаштування' })).toBeVisible();
  await page.getByTestId('open-friends').click();
  await expect(page.getByRole('dialog', { name: 'Друзі' })).toBeVisible();
  // «Грати» closes the panel.
  await page.getByRole('navigation').getByRole('button', { name: 'Грати' }).click();
  await expect(page.getByTestId('hub-panel')).toHaveCount(0);
  await context.close();
});

test('tablet: the panel ends above the live tab bar', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 820, height: 1180 } });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByTestId('open-skins').click();
  const panel = page.getByTestId('hub-panel');
  await expect(panel).toBeVisible();
  const p = await panel.boundingBox();
  const bar = await page.locator('.hub-tabbar').boundingBox();
  expect((p?.y ?? 0) + (p?.height ?? 0)).toBeLessThanOrEqual((bar?.y ?? 0) + 1);
  await page.getByTestId('open-profile').click();
  await expect(page.getByRole('dialog', { name: 'Профіль' })).toBeVisible();
  await context.close();
});
