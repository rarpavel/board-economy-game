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
      const w = window as unknown as { __hidden: boolean; __shown: boolean };
      w.__hidden = false;
      w.__shown = false;
      Object.defineProperty(Document.prototype, 'visibilityState', {
        configurable: true,
        get: () => (w.__hidden ? 'hidden' : 'visible'),
      });
      const proto = ServiceWorkerRegistration.prototype;
      const show = proto.showNotification;
      proto.showNotification = async function (...args) {
        await show.apply(this, args);
        w.__shown = true;
      };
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
    // Chromium drops a notice for good when the page asks for the list while it is being put up (60 of 60 in a bare page,
    // 0 of 60 when asked after). So the list is read once the show is over.
    await page.waitForFunction(
      () => (window as unknown as { __shown: boolean }).__shown,
      undefined,
      { timeout: 20_000 },
    );
    await expect.poll(notices).toEqual(['Твій хід']);

    await page.evaluate(() => {
      (window as unknown as { __hidden: boolean }).__hidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect.poll(notices).toEqual([]);
  } finally {
    await context.close();
  }
});
