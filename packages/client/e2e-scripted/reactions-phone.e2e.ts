/**
 * Round 2 H2: on a phone the dock's «Реакції» opens the picker over the island (not under the board in the card
 * slot), the slot shows it pressed, and Esc or a tap outside closes it. Upright and held sideways.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';
import { SETTLED } from './settled.ts';

const cases = [
  { name: '390×844', viewport: { width: 390, height: 844 }, layout: 'phonePortrait' },
  { name: '360×640', viewport: { width: 360, height: 640 }, layout: 'phonePortrait' },
  { name: '844×390', viewport: { width: 844, height: 390 }, layout: 'phoneLandscape' },
];

for (const c of cases) {
  test(`reactions open over the island on a ${c.name} phone`, async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({ viewport: c.viewport, hasTouch: true });
    try {
      const page = await context.newPage();
      await page.goto('/');
      await openPlay(page);
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Місця −' }).click();
      await page.getByRole('button', { name: 'Створити кімнату' }).click();
      await page.getByRole('button', { name: 'Старт' }).click();
      await page.locator('.role-card').first().click({ timeout: 20_000 });
      await expect(page.locator(`main.screen.match.${c.layout}`)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByTestId('match')).toHaveAttribute('data-motion', 'idle', SETTLED);

      const slot = page.getByTestId('dock-reactions');
      await slot.click();
      await expect(slot).toHaveAttribute('aria-pressed', 'true');
      const phrase = page.getByRole('button', { name: 'Гарна гра!' });
      await expect(phrase).toBeInViewport();
      // On top: a tap at its centre reaches it, not the board's canvas.
      const onTop = await phrase.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return at !== null && (at === el || el.contains(at));
      });
      expect(onTop).toBe(true);

      await page.keyboard.press('Escape');
      await expect(phrase).toBeHidden();
      await expect(slot).toHaveAttribute('aria-pressed', 'false');

      // A tap outside closes it; a second tap on the slot does too.
      await slot.click();
      await expect(phrase).toBeVisible();
      await page.getByTestId('dock-journal').click();
      await expect(phrase).toBeHidden();
      await expect(page.getByTestId('dock-journal')).toHaveAttribute('aria-pressed', 'true');
      await slot.click();
      await expect(phrase).toBeVisible();
      await expect(page.getByTestId('dock-journal')).toHaveAttribute('aria-pressed', 'false');
      await slot.click();
      await expect(phrase).toBeHidden();

      // A phrase sends and closes it.
      await slot.click();
      await phrase.click();
      await expect(phrase).toBeHidden();
    } finally {
      await context.close();
    }
  });
}
