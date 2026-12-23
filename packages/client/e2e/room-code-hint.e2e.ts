/**
 * Scenario audit r2 group 1 M-1: a character no room code has (0 for O, 1 for I…) says so under the field, instead
 * of a grey «Зайти» and the last refusal.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from './hub.ts';

for (const viewport of [
  { width: 360, height: 640 },
  { width: 1440, height: 900 },
]) {
  test(`${viewport.width}: a character codes never have is named under the field`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await openPlay(page);
    const field = page.getByRole('textbox', { name: 'Код кімнати' });
    await field.fill('rq0');
    const hint = page.getByTestId('code-bad-char');
    await expect(hint).toHaveText('У кодах кімнат немає символів: 0. Перевір код у друга');
    await expect(page.getByRole('button', { name: 'Зайти', exact: true })).toBeDisabled();
    const box = await hint.boundingBox();
    expect(box !== null && box.x >= 0 && box.x + box.width <= viewport.width).toBe(true);
    await field.fill('RQ7');
    await expect(hint).toHaveCount(0);
    // Scenario audit r2 group 1 M-1 review: a Ukrainian keyboard's Р and К are the code's P and K.
    await field.fill('РК7');
    await expect(hint).toHaveCount(0);
  });
}

test('a refusal stays under the field only while it holds the code that was sent', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await openPlay(page);
  const field = page.getByRole('textbox', { name: 'Код кімнати' });
  await field.fill('RQ7RQ7');
  await page.getByRole('button', { name: 'Зайти', exact: true }).click();
  const notice = page.getByTestId('notice');
  await expect(notice).toHaveText('Кімнати з таким кодом немає. Перевір літери або попроси новий');
  await field.fill('RQ7RQ9');
  await expect(notice).toHaveCount(0);
  await field.fill('RQ7RQ7');
  await expect(notice).toBeVisible();
});
