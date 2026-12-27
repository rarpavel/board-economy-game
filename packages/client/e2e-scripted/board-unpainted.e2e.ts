/**
 * Tech-lead 27.12: the screenshot tests hide the board canvas (`visibility: hidden`) while the island's life clock
 * draws 30 frames a second. The browser kept every such WebGL frame and drew them all later: after the match tab
 * closed, the next page painted nothing for 11 s here and 28–38 s on a CI runner, so its first click timed out
 * (tablet-baselines at 1023×768, dock-build after desktop-baselines). The board now skips frames of a canvas the
 * page does not paint.
 */
import { expect, test, type Browser } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

/** Milliseconds until a fresh page has painted two frames. */
async function firstFrames(browser: Browser): Promise<number> {
  const context = await browser.newContext({ viewport: { width: 1023, height: 768 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    const start = Date.now();
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    return Date.now() - start;
  } finally {
    await context.close();
  }
}

test('a hidden board canvas does not hold up the next page', async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 768, height: 1024 } });
  try {
    const page = await context.newPage();
    await page.goto('/');
    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.locator('.role-card').first().click();
    await expect(page.getByRole('button', { name: 'Кинути', exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await page.addStyleTag({ content: 'canvas { visibility: hidden !important; }' });
    // The life clock keeps running while the turn waits; without the fix 15 s of it froze the next page for 11 s.
    await page.waitForTimeout(15_000);
  } finally {
    await context.close();
  }
  expect(await firstFrames(browser)).toBeLessThan(3_000);
});
