/**
 * Scenario audit r2 group 6 H-1 (spec З110): a device whose session the server no longer knows (the account was
 * deleted or moved on another device) goes back to the first-launch steps with a note, instead of the usual hub and
 * a quiet new guest on «Грати».
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from './hub.ts';

async function onboard(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Українська' }).click();
  await page.getByTestId('birth-month').selectOption('3');
  await page.getByTestId('birth-year').selectOption('2000');
  await page.getByRole('button', { name: 'Далі' }).click();
  await expect(page.getByTestId('nick')).toBeVisible();
  await page.getByRole('button', { name: 'Далі' }).click();
  await expect(page.getByTestId('hub-play').or(page.locator('.hub-side'))).toBeVisible();
  // The hub has asked the server once, so this session counts as confirmed.
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('rollisle.sessionSeen')))
    .toBe('1');
}

/** The server forgets this device's session, as after a deletion or a move elsewhere. */
const forget = (page: Page): Promise<void> =>
  page.evaluate(() => localStorage.setItem('rollisle.session', 'gone-session'));

const SIGNED_OUT =
  'Цей пристрій вийшов з акаунта: акаунт видалили, перенесли на інший пристрій або вхід застарів. Увійди знову або почни з початку.';

test.use({ storageState: { cookies: [], origins: [] } });

for (const viewport of [
  { width: 360, height: 640 },
  { width: 1440, height: 900 },
]) {
  test(`${viewport.width}: on launch the device starts over and says why`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await onboard(page);
    await forget(page);
    await page.reload();
    await expect(page.getByTestId('session-signed-out')).toHaveText(SIGNED_OUT);
    await expect(page.getByRole('button', { name: 'Українська' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('rollisle.session'))).toBeNull();
    const box = await page.getByTestId('session-signed-out').boundingBox();
    expect(box !== null && box.x >= 0 && box.x + box.width <= viewport.width).toBe(true);
  });
}

test('«Грати» on a forgotten session makes no new guest', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await onboard(page);
  const guests: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/auth/sign-in/anonymous')) guests.push(r.url());
  });
  await openPlay(page);
  await forget(page);
  await page.getByRole('button', { name: 'Створити кімнату' }).click();
  await expect(page.getByTestId('session-signed-out')).toBeVisible({ timeout: 15_000 });
  expect(guests).toEqual([]);
});

test('English: the note is in English', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'English' }).click();
  await page.getByTestId('birth-month').selectOption('3');
  await page.getByTestId('birth-year').selectOption('2000');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByTestId('nick')).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByTestId('hub-play').or(page.locator('.hub-side'))).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('rollisle.sessionSeen')))
    .toBe('1');
  await forget(page);
  await page.reload();
  await expect(page.getByTestId('session-signed-out')).toHaveText(
    'This device is signed out: the account was deleted, moved to another device, or the sign-in expired. Sign in again or start over.',
  );
});
