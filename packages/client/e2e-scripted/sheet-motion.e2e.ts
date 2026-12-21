/**
 * Round 2 (u3 M1): the dock's sheet («Майно», «Журнал») rises in and fades out instead of changing in one frame.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

test('390×844: the dock sheet enters and leaves with motion', async ({ browser }) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click({ timeout: 20_000 });
    await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
      timeout: 20_000,
    });
    const sheet = page.locator('.match-sheet.framed');
    await page.getByTestId('dock-journal').click();
    await expect(sheet).toBeVisible();
    const entering = await sheet.evaluate((el) =>
      el.getAnimations({ subtree: true }).map((a) => (a as CSSAnimation).animationName),
    );
    expect(entering).toContain('rl-rise');

    await page.getByTestId('dock-journal').click();
    // Right after the tap the sheet is hidden to the page but still on screen, fading.
    const leaving = await sheet.evaluate((el) => ({
      hidden: el.hasAttribute('hidden'),
      display: getComputedStyle(el).display,
      fading: el.getAnimations().some((a) => (a as CSSTransition).transitionProperty === 'opacity'),
    }));
    expect(leaving).toEqual({ hidden: true, display: 'flex', fading: true });
    await expect(sheet).toBeHidden();
  } finally {
    await context.close();
  }
});
