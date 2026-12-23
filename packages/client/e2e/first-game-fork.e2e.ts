/**
 * #95 decision 4: after onboarding without an invite link the hub shows the solo fork once. «Так, почати навчальну партію» starts
 * the first game at once; «Ні, лише коротко: чим ця гра інша» → «3 відмінності» → «Грати» starts a match against bots (UI redesign
 * S10, one tap each); the fork does not come back.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';

async function onboarded(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    viewport: { width: 360, height: 640 },
  });
  const page = await context.newPage();
  await page.goto('/');
  await page.getByRole('button', { name: 'Українська' }).click();
  await page.getByTestId('birth-month').selectOption('3');
  await page.getByTestId('birth-year').selectOption('2000');
  await page.getByRole('button', { name: 'Далі' }).click();
  await expect(page.getByRole('heading', { name: 'Як тебе звати в грі?' })).toBeVisible();
  await page.getByRole('button', { name: 'Далі' }).click();
  // Menus clarity audit r1 H3: on a 640 px phone «Як граємо?» waits while the question is on screen.
  await expect(page.getByTestId('hub-play')).toBeVisible();
  return { page, close: () => context.close() };
}

test('«Так, почати навчальну партію» starts the first game against bots at once', async ({
  browser,
}) => {
  const { page, close } = await onboarded(browser);
  try {
    await expect(page.getByTestId('onb-fork')).toBeVisible();
    await page.getByRole('button', { name: 'Так, почати навчальну партію' }).click();
    // The «Перша гра» preset gives the Builder itself (issue 95 decision 2): its card replaces the role pick.
    await page.getByTestId('first-role').waitFor({ timeout: 20_000 });
    await expect(page.getByTestId('board-slot').locator('canvas')).toHaveCount(1);
  } finally {
    await close();
  }
});

test('«Ні, лише коротко: чим ця гра інша» → «3 відмінності» → «Грати» starts a match; the fork does not come back', async ({
  browser,
}) => {
  const { page, close } = await onboarded(browser);
  try {
    await page.getByRole('button', { name: 'Ні, лише коротко: чим ця гра інша' }).click();
    const diff = page.getByTestId('onb-diff');
    await expect(diff.getByRole('heading', { name: 'Що тут інакше' })).toBeVisible();
    await expect(diff.locator('li')).toHaveCount(3);
    await expect(diff).toContainText('20 хв за годинником');
    await expect(diff).toContainText('≥67%');
    await diff.getByRole('button', { name: 'Грати' }).click();
    // A regular match, not the «Перша гра» preset: the role pick, not the Builder's card.
    await page.getByTestId('role-pick').waitFor({ timeout: 20_000 });
    await expect(page.getByTestId('first-role')).toHaveCount(0);
    expect(
      await page.evaluate(() => [
        localStorage.getItem('rl.forkPending'),
        localStorage.getItem('rl.firstOfferSeen'),
      ]),
    ).toEqual([null, '1']);
  } finally {
    await close();
  }
});

test('«✕» closes the first-run question without starting a match', async ({ browser }) => {
  const { page, close } = await onboarded(browser);
  try {
    await page.getByTestId('onb-fork').getByRole('button', { name: 'Закрити' }).click();
    await expect(page.getByTestId('onb-fork')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Як граємо?' })).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('hub-play')).toBeVisible();
    await expect(page.getByTestId('onb-fork')).toHaveCount(0);
  } finally {
    await close();
  }
});
