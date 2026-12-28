/**
 * UI redesign S1: on a phone the hub is a scene with the big «Грати» and two tiles; the ways to play open in the
 * «Грати» sheet. From 768 px they are the panel on the right of the hub.
 */
import { expect, test } from '@playwright/test';

test('a phone opens the ways to play in the «Грати» sheet', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    const hero = page.getByTestId('hub-play');
    await expect(hero).toBeVisible();
    // The big button and the tiles sit above the tab bar, without scrolling.
    const box = await hero.boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThan(640);
    await expect(page.getByRole('button', { name: 'Створити кімнату', exact: true })).toHaveCount(
      0,
    );

    await hero.click();
    const sheet = page.getByTestId('play-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByTestId('play-bots')).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Створити кімнату' })).toBeVisible();
    // The hub behind the modal sheet is inert: its «Ввести код» tile is not a button to find, the sheet's «Зайти» is.
    await expect(page.getByRole('button', { name: 'Ввести код', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Зайти', exact: true })).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    await page.getByTestId('hub-code').click();
    await expect(page.getByRole('textbox', { name: 'Код кімнати' })).toBeFocused();
  } finally {
    await context.close();
  }
});

test('from 768 px the ways to play are a panel beside the scene', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.getByTestId('hub-play')).toHaveCount(0);
    const panel = page.locator('.hub-side');
    await expect(panel.getByRole('heading', { name: 'Як граємо?' })).toBeVisible();
    await expect(panel.getByTestId('play-bots')).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Створити кімнату' })).toBeVisible();
    const box = await panel.boundingBox();
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeGreaterThan(1300);
  } finally {
    await context.close();
  }
});
