/**
 * Issue 107 decision 1: «Розмір тексту» in Settings scales all DOM type (rem) 100–200 % in 10 % steps, survives a
 * reload, and from 150 % marks the root for the large-text rules (D172).
 */
import { expect, test } from '@playwright/test';

test('«Розмір тексту» scales the type and is kept on the device', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  const page = await context.newPage();
  await page.goto('/');
  const bodySize = () =>
    page.evaluate(() => Number.parseFloat(getComputedStyle(document.body).fontSize));
  expect(await bodySize()).toBe(16);

  await page.getByTestId('open-settings').click();
  const slider = page.getByRole('slider', { name: 'Розмір тексту' });
  await expect(slider).toHaveAttribute('aria-valuetext', '100%');
  await expect(page.getByRole('button', { name: 'Розмір тексту −' })).toBeDisabled();
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Розмір тексту +' }).click();
  await expect(slider).toHaveAttribute('aria-valuetext', '150%');
  await expect(page.locator('html[data-text-large]')).toHaveCount(1);
  expect(await bodySize()).toBe(24);

  await slider.fill('200');
  await expect(slider).toHaveAttribute('aria-valuetext', '200%');
  await expect(page.getByRole('button', { name: 'Розмір тексту +' })).toBeDisabled();
  expect(await bodySize()).toBe(32);

  await page.reload();
  expect(await bodySize()).toBe(32);
  await page.getByTestId('open-settings').click();
  await page.getByRole('button', { name: 'Розмір тексту −' }).click();
  await expect(page.getByRole('slider', { name: 'Розмір тексту' })).toHaveAttribute(
    'aria-valuetext',
    '190%',
  );
  await context.close();
});
