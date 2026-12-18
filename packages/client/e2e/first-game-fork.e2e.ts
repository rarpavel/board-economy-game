/**
 * #95 decision 4: after onboarding without an invite link the hub shows the solo fork once. «Ні, навчи мене» →
 * «Зіграти першу гру» starts a match against bots; «Так, покажи різницю» → «3 відмінності» → the hub, no fork again.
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
  await expect(page.getByRole('heading', { name: 'Як граємо?' })).toBeVisible();
  return { page, close: () => context.close() };
}

test('«Ні, навчи мене» → «Зіграти першу гру» starts a match against bots', async ({ browser }) => {
  const { page, close } = await onboarded(browser);
  try {
    await expect(page.getByTestId('onb-fork')).toBeVisible();
    await page.getByRole('button', { name: 'Ні, навчи мене' }).click();
    await page.getByRole('button', { name: 'Зіграти першу гру' }).click();
    // The «Перша гра» preset gives the Builder itself (issue 95 decision 2): its card replaces the role pick.
    await page.getByTestId('first-role').waitFor({ timeout: 20_000 });
    await expect(page.getByTestId('board-slot').locator('canvas')).toHaveCount(1);
  } finally {
    await close();
  }
});

test('«Так, покажи різницю» → «3 відмінності» → the hub; the fork does not come back', async ({
  browser,
}) => {
  const { page, close } = await onboarded(browser);
  try {
    await page.getByRole('button', { name: 'Так, покажи різницю' }).click();
    const diff = page.getByTestId('onb-diff');
    await expect(diff.getByRole('heading', { name: 'Що тут інакше' })).toBeVisible();
    await expect(diff.locator('li')).toHaveCount(3);
    await expect(diff).toContainText('20 хв за годинником');
    await expect(diff).toContainText('≥67%');
    await diff.getByRole('button', { name: 'Грати' }).click();
    await expect(page.getByTestId('onb-diff')).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Як граємо?' })).toBeVisible();
    await expect(page.getByTestId('onb-fork')).toHaveCount(0);
  } finally {
    await close();
  }
});
