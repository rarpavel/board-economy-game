/**
 * Retention audit r3 (spec §25 З330): on the playtest site the page and the game server share one address
 * (deploy/playtest/Caddyfile), so the server's session cookie reaches the browser and stays there for 180 days. A
 * browser that wiped localStorage but kept the cookie (Safari after 7 days away) could not make a guest again: the
 * server refused the anonymous sign-in for a signed-in cookie, and the age step said «Немає зв'язку» for ever. Now the
 * same player comes back.
 *
 * The e2e pair runs on two ports, where the cookie never applies. Here the page is opened on the game server's own
 * address: everything but the server's routes is answered by the dev server, so the browser sees one origin.
 */
import { expect, test, type Browser, type Page } from '@playwright/test';

const SERVER = 'http://127.0.0.1:2577';
const WEB = 'http://127.0.0.1:5183';
const TOKEN_KEY = 'rollisle.session';

/** Paths the game server itself answers; the rest is the client from the dev server. */
const SERVER_PATHS = /^\/(api|matchmake|healthz)(\/|$)/;

async function oneOrigin(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({
    storageState: { cookies: [], origins: [] },
    serviceWorkers: 'block',
  });
  await context.route(`${SERVER}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (SERVER_PATHS.test(url.pathname)) return route.continue();
    const response = await route.fetch({ url: `${WEB}${url.pathname}${url.search}` });
    return route.fulfill({ response });
  });
  return { page: await context.newPage(), close: () => context.close() };
}

async function onboard(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Українська' }).click();
  await page.getByTestId('birth-month').selectOption('3');
  await page.getByTestId('birth-year').selectOption('2000');
  await page.getByRole('button', { name: 'Далі' }).click();
  await expect(page.getByRole('heading', { name: 'Як тебе звати в грі?' })).toBeVisible();
  const nick = (await page.getByTestId('nick').textContent()) ?? '';
  expect(nick).toMatch(/^[\p{L}]+ \d{4}$/u);
  return nick;
}

const token = (page: Page): Promise<string | null> =>
  page.evaluate((key) => localStorage.getItem(key), TOKEN_KEY);

test('localStorage wiped, cookie kept: the same guest comes back after the age step', async ({
  browser,
}) => {
  const { page, close } = await oneOrigin(browser);
  try {
    await page.goto(`${SERVER}/`);
    const nick = await onboard(page);
    const first = await token(page);
    expect(first).not.toBeNull();
    const cookies = await page.context().cookies(SERVER);
    expect(cookies.some((c) => c.name.endsWith('session_token'))).toBe(true);

    await page.evaluate(() => localStorage.clear());
    await page.reload();
    const again = await onboard(page);
    expect(again).toBe(nick);
    expect(await token(page)).toBe(first);
    await page.getByRole('button', { name: 'Далі' }).click();
    await expect(page.getByTestId('hub-play').or(page.locator('.hub-side'))).toBeVisible();
  } finally {
    await close();
  }
});

test('both wiped (a private tab): a new guest, not a dead end', async ({ browser }) => {
  const { page, close } = await oneOrigin(browser);
  try {
    await page.goto(`${SERVER}/`);
    await onboard(page);
    const first = await token(page);
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await onboard(page);
    const second = await token(page);
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
  } finally {
    await close();
  }
});

test('a cookie of a session the server dropped: a new guest, not a dead end', async ({
  browser,
}) => {
  const { page, close } = await oneOrigin(browser);
  try {
    await page.goto(`${SERVER}/`);
    await onboard(page);
    const first = await token(page);
    const cookie = (await page.context().cookies(SERVER)).find((c) =>
      c.name.endsWith('session_token'),
    );
    if (cookie === undefined) throw new Error('no session cookie');
    // The session ends on the server (sign-out by its token, as «Вийти» does), and the browser keeps its cookie.
    const out = await page.request.post(`${SERVER}/api/auth/sign-out`, {
      headers: { authorization: `Bearer ${first ?? ''}`, origin: SERVER },
    });
    expect(out.ok()).toBe(true);
    await page.context().clearCookies();
    await page.context().addCookies([cookie]);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await onboard(page);
    const second = await token(page);
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
  } finally {
    await close();
  }
});

test('a device that started over (signed out, deleted): the cookie never brings the old player back', async ({
  browser,
}) => {
  const { page, close } = await oneOrigin(browser);
  try {
    await page.goto(`${SERVER}/`);
    await onboard(page);
    const first = await token(page);
    // What startOver leaves (app/sessionCheck.ts), with the old session's cookie still in the browser.
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('rollisle.leftSession', '1');
    });
    await page.reload();
    await onboard(page);
    const second = await token(page);
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    expect(await page.evaluate(() => localStorage.getItem('rollisle.leftSession'))).toBeNull();
    // The old session is over on the server, not just forgotten here.
    const old = await page.request.get(`${SERVER}/api/auth/get-session`, {
      headers: { authorization: `Bearer ${first ?? ''}`, cookie: '' },
    });
    expect(await old.json()).toBeNull();
  } finally {
    await close();
  }
});

test('a game moved here by code (З331): after a wipe of localStorage the moved player comes back', async ({
  browser,
}) => {
  const old = await oneOrigin(browser);
  const fresh = await oneOrigin(browser);
  try {
    await old.page.goto(`${SERVER}/`);
    await onboard(old.page);
    const res = await old.page.request.post(`${SERVER}/api/session/transfer`, {
      headers: { authorization: `Bearer ${(await token(old.page)) ?? ''}` },
    });
    const { code } = (await res.json()) as { code: string };

    await fresh.page.goto(`${SERVER}/`);
    await fresh.page.getByRole('button', { name: 'Українська' }).click();
    await fresh.page.getByRole('button', { name: 'Переношу гру зі старого пристрою' }).click();
    await fresh.page.getByTestId('transfer-input').fill(code);
    const claimed = fresh.page.waitForResponse((r) => r.url().endsWith('/api/session/claim'));
    await fresh.page.getByRole('button', { name: 'Перенести сюди' }).click();
    // The claim itself leaves the cookie, before any other request of the hub.
    expect((await (await claimed).headerValue('set-cookie')) ?? '').toMatch(/session_token=/);
    await expect(
      fresh.page.getByTestId('hub-play').or(fresh.page.locator('.hub-side')),
    ).toBeVisible();
    const moved = await token(fresh.page);
    expect(moved).not.toBeNull();

    await fresh.page.evaluate(() => localStorage.clear());
    await fresh.page.reload();
    await onboard(fresh.page);
    expect(await token(fresh.page)).toBe(moved);
  } finally {
    await old.close();
    await fresh.close();
  }
});
