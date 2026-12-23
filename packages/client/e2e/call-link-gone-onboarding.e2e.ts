/**
 * Scenario audit r1 group 4 M2: a new person opened a «Покликати друга» link that was already used and learned it only
 * after the whole onboarding. The notice now shows from the nick step (right after the age step: nothing reaches the
 * server before it, issue 100), and the hub opens after the onboarding.
 */
import { expect, test } from '@playwright/test';

test('a used «Покликати друга» link says so during the onboarding', async ({ browser }) => {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 390, height: 844 },
  });
  try {
    const page = await context.newPage();
    const early: string[] = [];
    let ageDone = false;
    page.on('request', (r) => {
      if (!ageDone && r.url().includes('/api/')) early.push(r.url());
    });
    await page.route('**/api/invites/UsEd123456/preview', (route) =>
      route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' } }),
    );
    await page.goto('/c/UsEd123456');
    await page.getByRole('button', { name: 'Українська' }).click();
    await page.getByTestId('birth-month').selectOption('3');
    await page.getByTestId('birth-year').selectOption('2000');
    expect(early).toEqual([]);
    ageDone = true;
    await page.getByRole('button', { name: 'Далі' }).click();
    await expect(page.getByRole('heading', { name: 'Як тебе звати в грі?' })).toBeVisible();
    await expect(page.getByTestId('invite-gone')).toHaveText(
      'Запрошення вже недійсне: місце зайняте або партія пішла далі',
    );
    await expect(page).toHaveURL(/\/$/);
  } finally {
    await context.close();
  }
});
