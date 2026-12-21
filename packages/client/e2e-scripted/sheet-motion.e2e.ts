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
    // The tap and the read run in one page task: a slow runner would let a 220 ms entrance end between two calls.
    const tapAndRead = (): Promise<{
      hidden: boolean;
      display: string;
      names: string[];
      fading: boolean;
    }> =>
      page.evaluate(async () => {
        document.querySelector<HTMLElement>('[data-testid="dock-journal"]')?.click();
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        const el = document.querySelector('.match-sheet.framed');
        if (el === null) throw new Error('no sheet');
        const all = el.getAnimations({ subtree: true });
        return {
          hidden: el.hasAttribute('hidden'),
          display: getComputedStyle(el).display,
          names: all.map((a) => (a as CSSAnimation).animationName).filter(Boolean),
          fading: el
            .getAnimations()
            .some((a) => (a as CSSTransition).transitionProperty === 'opacity'),
        };
      });
    const entering = await tapAndRead();
    expect(entering.hidden).toBe(false);
    expect(entering.names).toContain('rl-rise');
    await expect(sheet).toBeVisible();

    // Right after the tap the sheet is hidden to the page but still on screen, fading.
    const leaving = await tapAndRead();
    expect(leaving).toMatchObject({ hidden: true, display: 'flex', fading: true });
    await expect(sheet).toBeHidden();
  } finally {
    await context.close();
  }
});
