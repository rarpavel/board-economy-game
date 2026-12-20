/**
 * UI redesign S1: the hub navigates by a bottom tab bar on a phone and a tablet and by a left rail on a desktop.
 * Five destinations; the open one is marked aria-current=page; «Налаштування» is the gear, not a destination.
 */
import { expect, test } from '@playwright/test';

test('a phone switches hub destinations in the bottom tab bar', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    const bar = page.getByRole('navigation', { name: 'Розділи' });
    await expect(bar.getByRole('button')).toHaveText([
      'Друзі',
      'Ліга',
      'Грати',
      'Скіни',
      'Профіль',
    ]);
    await expect(bar.getByRole('button', { name: 'Грати' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    // The bar sits at the bottom of the window.
    const box = await bar.boundingBox();
    expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(640);

    await page.getByTestId('open-skins').click();
    await expect(page.getByRole('heading', { name: 'Скіни' })).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Скіни' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await page.getByTestId('open-league').click();
    await expect(page.getByTestId('tab-league')).toHaveAttribute('aria-selected', 'true');
    await page.getByTestId('open-friends').click();
    await expect(page.getByTestId('tab-friends')).toHaveAttribute('aria-selected', 'true');
    // The screen's own tabs keep the bar in step, and the bar can go back to «Друзі».
    await page.getByTestId('tab-league').click();
    await expect(page.getByTestId('open-league')).toHaveAttribute('aria-current', 'page');
    await page.getByTestId('open-friends').click();
    await expect(page.getByTestId('tab-friends')).toHaveAttribute('aria-selected', 'true');
    // The bar keeps focus when a destination opens (one shell for every state).
    await page.getByTestId('open-skins').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('open-skins')).toBeFocused();

    await bar.getByRole('button', { name: 'Грати' }).click();
    await expect(page.getByRole('heading', { name: 'Як граємо?' })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('a desktop navigates by the left rail with «Налаштування» at its foot', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    const rail = page.getByRole('navigation', { name: 'Розділи' });
    await expect(rail.getByRole('button')).toHaveText([
      'Грати',
      'Друзі',
      'Ліга',
      'Скіни',
      'Профіль',
      'Налаштування',
    ]);
    const box = await rail.boundingBox();
    expect(Math.round(box?.x ?? -1)).toBe(0);
    expect(Math.round(box?.height ?? 0)).toBe(900);

    await page.getByTestId('open-profile').click();
    await expect(page.getByRole('dialog', { name: 'Профіль' })).toBeVisible();
    // The hub behind the panel is hidden from the accessibility tree, so the item is found by its test id.
    await expect(page.getByTestId('open-profile')).toHaveAttribute('aria-current', 'page');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Профіль' })).toBeHidden();
    await expect(rail.getByRole('button', { name: 'Грати' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  } finally {
    await context.close();
  }
});
