/**
 * Spec §25 З940. On a small phone the consent card of a newcomer stood above «Грати» and pushed it, with the tiles, under
 * the bar. Now it follows them. The system «back» closes the «Грати» sheet and the challenge list, not the game.
 */
import { expect, test, type Page } from '@playwright/test';

const phone = { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true };

const bottom = async (page: Page, id: string): Promise<number> => {
  const box = await page.getByTestId(id).boundingBox();
  if (box === null) throw new Error(`${id} is not on the page`);
  return box.y + box.height;
};

test('360×640: «Грати» and the tiles are above the bar while the consent card waits', async ({
  browser,
}) => {
  const context = await browser.newContext(phone);
  try {
    const page = await context.newPage();
    await page.goto('/');
    // As after onboarding: the question is not answered yet (analytics.ts).
    await page.evaluate(() => localStorage.setItem('rl.analytics.consent', 'pending'));
    await page.reload();
    await expect(page.getByTestId('consent-card')).toBeAttached();
    const barTop = (await page.locator('.hub-tabbar').boundingBox())?.y ?? 0;
    expect(await bottom(page, 'hub-play')).toBeLessThanOrEqual(barTop);
    expect(await bottom(page, 'hub-code')).toBeLessThanOrEqual(barTop);
  } finally {
    await context.close();
  }
});

test('«back» closes the sheets one after another and stays in the game', async ({ browser }) => {
  const context = await browser.newContext(phone);
  try {
    const page = await context.newPage();
    await page.goto('/');
    await page.getByTestId('hub-play').click();
    await expect(page.getByTestId('play-sheet')).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('play-sheet')).toBeHidden();
    await page.getByTestId('hub-play').click();
    await page.getByTestId('challenges-open').click();
    await expect(page.getByTestId('challenge-sheet')).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('challenge-sheet')).toBeHidden();
    await expect(page.getByTestId('hub-play')).toBeVisible();

    // A sheet closed on screen leaves its entry for the next one: no «back» that does nothing for each opening.
    const entries = await page.evaluate(() => history.length);
    for (let i = 0; i < 3; i++) {
      await page.getByTestId('hub-play').click();
      await page.getByTestId('play-sheet').getByRole('button', { name: 'Закрити' }).click();
      await expect(page.getByTestId('play-sheet')).toBeHidden();
    }
    expect(await page.evaluate(() => history.length)).toBe(entries);
  } finally {
    await context.close();
  }
});
