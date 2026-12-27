/**
 * Scenario audit r2 group 4 H-1 (spec §25 З108): on a phone a `/f/{code}` link opened «Друзі» with no word of who
 * calls, the filled code and «Додати» below the screen. Now a card on top names the friend (when the server may) and
 * «Додати в друзі» sends the request from there; in English too, and without a nick for a hidden one.
 */
import { expect, test, type Route } from '@playwright/test';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST',
};
const reply = (route: Route, json: unknown): Promise<void> =>
  route.request().method() === 'OPTIONS'
    ? route.fulfill({ status: 204, headers: CORS })
    : route.fulfill({ status: 200, json, headers: CORS });

const SMALL = { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true } as const;

for (const c of [
  {
    lang: 'uk',
    owner: { own: false, nick: 'Марта', tag: 12 },
    title: 'Марта #0012 кличе тебе в друзі',
    add: 'Додати в друзі',
    sent: 'Запит надіслано',
  },
  {
    lang: 'en',
    owner: { own: false, nick: 'Marta', tag: 12 },
    title: 'Marta #0012 wants to be your friend',
    add: 'Add friend',
    sent: 'Request sent',
  },
  {
    lang: 'uk',
    owner: { own: false, nick: null, tag: null },
    title: 'Тебе кличуть у друзі за кодом ABCD34',
    add: 'Додати в друзі',
    sent: 'Запит надіслано',
  },
]) {
  test(`a friend link names who calls on a 360 px phone (${c.lang}, ${c.title})`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      ...SMALL,
      locale: c.lang === 'en' ? 'en-US' : 'uk-UA',
    });
    try {
      // The browser's language picks the catalogue (onboarding is past).
      await context.addInitScript(() => localStorage.setItem('rollisle.session', 'e2e-token'));
      const page = await context.newPage();
      let sent: unknown = null;
      await page.route('**/api/friends', (route) =>
        reply(route, { code: 'QRTY79', tag: 5, friends: [], incoming: [] }),
      );
      await page.route('**/api/friends/recent', (route) => reply(route, { players: [] }));
      await page.route('**/api/friends/code/ABCD34', (route) => reply(route, c.owner));
      await page.route('**/api/friends/requests', (route) => {
        if (route.request().method() === 'POST') sent = route.request().postDataJSON();
        return reply(route, { ok: 'sent' });
      });
      await page.goto('/f/abcd34');
      const card = page.getByTestId('friend-link-card');
      await expect(card.getByTestId('friend-link-title')).toHaveText(c.title);
      const add = card.getByRole('button', { name: c.add, exact: true });
      await expect(add).toBeInViewport({ ratio: 1 });
      await add.click();
      await expect(card.getByTestId('friend-link-line')).toHaveText(c.sent);
      await expect(add).toHaveCount(0);
      expect(sent).toEqual({ source: 'link', code: 'ABCD34' });
    } finally {
      await context.close();
    }
  });
}

test('my own link says so instead of offering to add me', async ({ browser }) => {
  const context = await browser.newContext(SMALL);
  try {
    await context.addInitScript(() => localStorage.setItem('rollisle.session', 'e2e-token'));
    const page = await context.newPage();
    await page.route('**/api/friends', (route) =>
      reply(route, { code: 'ABCD34', tag: 5, friends: [], incoming: [] }),
    );
    await page.route('**/api/friends/recent', (route) => reply(route, { players: [] }));
    await page.route('**/api/friends/code/ABCD34', (route) => reply(route, { own: true }));
    await page.goto('/f/ABCD34');
    const card = page.getByTestId('friend-link-card');
    await expect(card).toContainText('Це твоє власне посилання');
    await expect(card.getByRole('button')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
