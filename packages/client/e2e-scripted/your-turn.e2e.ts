/**
 * issue 120 decision 6: «Твій хід» as a local notice while the match tab is hidden, only with notifications granted,
 * and gone once the tab is back. The host moves first here (scripted server). The tab is "hidden" by overriding
 * `document.visibilityState`, which a headless page cannot change on its own.
 */
import { expect, test } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

// The headless shell always reports notifications as denied; the full Chromium honours a granted permission.
test.use({ channel: 'chromium' });

test('«Твій хід» shows while the tab is hidden and closes when it is back', async ({ browser }) => {
  test.setTimeout(60_000);
  const context = await browser.newContext({ permissions: ['notifications'] });
  try {
    await context.addInitScript(() => {
      const w = window as unknown as { __hidden: boolean };
      w.__hidden = false;
      Object.defineProperty(Document.prototype, 'visibilityState', {
        configurable: true,
        get: () => (w.__hidden ? 'hidden' : 'visible'),
      });
    });
    const page = await context.newPage();
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    const notices = (): Promise<unknown> =>
      page.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        return (await reg.getNotifications({ tag: 'yourTurn' })).map((n) => n.body);
      });

    await openPlay(page);
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Місця −' }).click();
    await page.getByRole('button', { name: 'Створити кімнату' }).click();
    await page.getByRole('button', { name: 'Старт' }).click();
    await page.evaluate(() => {
      (window as unknown as { __hidden: boolean }).__hidden = true;
    });
    await page.locator('.role-card').first().click();
    await expect.poll(notices, { timeout: 20_000 }).toEqual(['Твій хід']);

    await page.evaluate(() => {
      (window as unknown as { __hidden: boolean }).__hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(notices).toEqual([]);
  } finally {
    await context.close();
  }
});
