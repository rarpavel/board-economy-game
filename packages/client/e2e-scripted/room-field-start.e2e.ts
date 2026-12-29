/**
 * Spec §25 З630: a room on another field starts with that field's names, not the Ukrainian ones, while the pack's
 * pictures are still on their way. З631: a role's name stays whole on a 412 px phone.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

test('the field’s own names come before its pictures; a role’s name is one line', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({
    viewport: { width: 412, height: 839 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    await context.addInitScript(() => localStorage.setItem('rl.roomSkin', 'skin.fantasy'));
    const page = await context.newPage();
    // The board's pictures never come during the test; the hub's own (З963) do, or its page would never finish loading.
    await page.route(/\/skins\/(?!.*\/hub\/).*\.webp$/, () => undefined);
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await expect(page.getByTestId('room-field')).toHaveText('Поле: Мерехтливий острів');
    await page.getByRole('button', { name: 'Старт' }).click();
    const names = page.getByTestId('role-pick').locator('.role-name');
    await expect(names).toHaveCount(2, { timeout: 30_000 });
    const lines = await names.evaluateAll((all) =>
      all.map((el) => {
        const text = document.createRange();
        text.selectNodeContents(el);
        return text.getClientRects().length;
      }),
    );
    expect(lines).toEqual([1, 1]);
    const plan = page.getByTestId('plan-field');
    await expect(plan).toContainText('Сонний туман');
    await expect(plan).not.toContainText('Карантин документів');
  } finally {
    await context.close();
  }
});

test('the names stay while a pack whose pictures failed is asked for again', async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  try {
    await context.addInitScript(() => localStorage.setItem('rl.roomSkin', 'skin.fantasy'));
    const page = await context.newPage();
    let manifests = 0;
    await page.route('**/skins/**/*.webp', (route) => route.fulfill({ status: 404 }));
    // Every manifest asked for after the pictures failed never comes.
    let failed = false;
    page.on('console', (m) => (failed ||= m.text().includes('skin failed to load')));
    await page.route('**/skins/fantasy/*/manifest.json', (route) => {
      if (!failed) return route.continue();
      manifests += 1;
      return undefined;
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    const plan = page.getByTestId('plan-field');
    await expect(plan).toContainText('Сонний туман', { timeout: 30_000 });
    await expect.poll(() => manifests, { timeout: 30_000 }).toBeGreaterThan(0);
    await expect(plan).toContainText('Сонний туман');
  } finally {
    await context.close();
  }
});
