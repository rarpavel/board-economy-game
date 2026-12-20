/**
 * issue 120: the app is installable (manifest, icons, service worker at `/sw.js`), the worker gets the push texts
 * in the app's language, and Settings shows «Сповіщення» when the server has push on. The local server has no VAPID
 * key, so `/api/push/key` is stubbed; a real push subscription needs the browser's push service and is not run here.
 */
import { expect, test, type Route } from '@playwright/test';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE',
};
// The headless shell always reports notifications as denied; the new headless mode of the full Chromium
// (installed by `playwright install chromium` too) honours a granted permission.
test.use({ channel: 'chromium' });

const reply = (route: Route, status: number, json: unknown): Promise<void> =>
  route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ status, json, headers: CORS });

test('installable: manifest, icons and an active service worker at the root', async ({
  browser,
}) => {
  const context = await browser.newContext({ locale: 'uk-UA' });
  try {
    const page = await context.newPage();
    await page.goto('/');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBe('/manifest.webmanifest');
    const manifest = (await (await page.request.get(href ?? '')).json()) as {
      name: string;
      start_url: string;
      display: string;
      icons: { src: string; sizes: string; type: string }[];
    };
    expect(manifest).toMatchObject({ name: 'Rollisle', start_url: '/', display: 'standalone' });
    for (const size of ['192x192', '512x512']) {
      const icon = manifest.icons.find((i) => i.sizes === size && i.type === 'image/png');
      expect(icon, size).toBeDefined();
      const res = await page.request.get(icon?.src ?? '');
      expect(res.ok()).toBe(true);
      expect(res.headers()['content-type']).toContain('image/png');
    }
    const worker = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return { script: reg.active?.scriptURL ?? null, scope: reg.scope };
    });
    expect(worker.script).toMatch(/\/sw\.js$/);
    expect(new URL(worker.scope).pathname).toBe('/');
  } finally {
    await context.close();
  }
});

test('push texts follow the app language; Settings shows «Сповіщення» when push is on', async ({
  browser,
}) => {
  // With notifications granted (and no subscription yet) the page offers to turn push on.
  const context = await browser.newContext({ locale: 'uk-UA', permissions: ['notifications'] });
  try {
    await context.addInitScript(() => localStorage.setItem('rollisle.session', 'e2e-token'));
    const page = await context.newPage();
    await page.route('**/api/inbox', (route) => reply(route, 200, { requests: [], invites: [] }));
    await page.route('**/api/push/key', (route) =>
      reply(route, 200, { publicKey: `B${'A'.repeat(86)}` }),
    );
    const texts = (): Promise<unknown> =>
      page.evaluate(async () => {
        const res = await caches.match('/__rl/push-texts.json');
        return res === undefined ? null : ((await res.json()) as unknown);
      });
    await page.goto('/');
    await expect.poll(texts).toMatchObject({ friendInvite: '{nick} кличе грати' });

    // A push as the browser's push service would deliver it (DevTools protocol): the worker words it in UK.
    const cdp = await context.newCDPSession(page);
    const registered = new Promise<string>((resolve) => {
      cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => {
        const reg = e.registrations.find((r) => new URL(r.scopeURL).pathname === '/');
        if (reg !== undefined) resolve(reg.registrationId);
      });
    });
    await cdp.send('ServiceWorker.enable');
    await cdp.send('ServiceWorker.deliverPushMessage', {
      origin: new URL(page.url()).origin,
      registrationId: await registered,
      data: JSON.stringify({ kind: 'friendInvite', nick: 'Оля', url: '/r/ABCD34' }),
    });
    const shown = (): Promise<unknown> =>
      page.evaluate(async () => {
        const reg = await navigator.serviceWorker.ready;
        return (await reg.getNotifications()).map((n) => ({
          title: n.title,
          body: n.body,
          tag: n.tag,
        }));
      });
    await expect
      .poll(shown)
      .toEqual([{ title: 'Rollisle', body: 'Оля кличе грати', tag: 'friendInvite' }]);

    await page.getByTestId('open-settings').click();
    const group = page.getByTestId('push-settings');
    await expect(group).toBeVisible();
    await expect(page.getByRole('group', { name: 'Сповіщення' })).toBeVisible();
    await expect(page.getByTestId('push-enable')).toHaveText('Увімкнути сповіщення');

    await page.getByRole('combobox', { name: 'Мова' }).click();
    await page.getByRole('option', { name: 'English' }).click();
    await expect(page.getByTestId('push-enable')).toHaveText('Turn on notifications');
    await expect.poll(texts).toMatchObject({ friendInvite: '{nick} invites you to play' });
  } finally {
    await context.close();
  }
});
