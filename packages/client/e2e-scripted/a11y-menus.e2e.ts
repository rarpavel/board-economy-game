/**
 * Issue 108 (З770, WCAG 2.1 AA): axe finds no violation on the first-launch steps, the hub, its five screens,
 * «Налаштування» with «Як грати», and the waiting room, on a phone held upright (Ukrainian), sideways (English) and on
 * a desktop (both). The scripted server has no database, so the account's API is stubbed with page.route.
 */
import { expect, test, type Page } from '@playwright/test';
import { expectNoAxeViolations } from '../e2e/axe.ts';
import { openPlay } from '../e2e/hub.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
};

const REQUEST = '0b7f4d6e-3a52-4c1e-9f0a-6d2b8c4e1a77';

/** What `GET` answers, by the path after /api/. A player with friends, goals, items and past matches. */
const API: Readonly<Record<string, unknown>> = {
  me: { policy: { nudges: true } },
  inbox: { requests: [], invites: [] },
  items: { owned: [], wanted: [] },
  'profile/appearance': { appearance: {} },
  'profile/progress': { level: 4, stars: 0, xp: 120, next: 400, xpTotal: 1120 },
  'profile/stats': { matches: 12, wins: 3, role: 'builder', rents: 41 },
  'profile/matches': {
    matches: [
      { matchId: REQUEST, place: 1, xp: 120, people: 3, finishedAt: '2026-12-20T18:00:00Z' },
      { matchId: 'm2', place: 3, xp: 40, people: 1, finishedAt: '2026-12-19T18:00:00Z' },
    ],
  },
  'profile/achievements': {
    achievements: [
      { id: 'G01', count: 1, target: 1, unlockedAt: '2026-12-19T18:00:00Z' },
      { id: 'S01', count: 2, target: 5, unlockedAt: null },
      { id: 'C01', count: 0, target: 3, unlockedAt: null },
    ],
  },
  goals: {
    goals: [
      { slot: 0, id: 'W01', group: 'game', target: 3, progress: 1, done: false },
      { slot: 1, id: 'W02', group: 'game', target: 2, progress: 2, done: true },
    ],
    canReplace: true,
    resetsAt: '2099-01-05T00:00:00Z',
    goalXp: 50,
  },
  friends: {
    code: 'ABCD34',
    tag: 5,
    requestsFrom: 'all',
    friends: [
      { userId: 'u1', nick: 'Лис', tag: 1, status: { kind: 'lastSeen', days: 2 } },
      { userId: 'u2', nick: 'Кіт', tag: 7, status: { kind: 'online' } },
    ],
    incoming: [{ id: REQUEST, fromUserId: 'u3', nick: 'Їжак', tag: 9 }],
    blocked: [{ userId: 'u4', nick: 'Вовк', tag: 11 }],
  },
  'friends/recent': { players: [{ userId: 'u5', nick: 'Сова', tag: 12, matchId: REQUEST }] },
  league: {
    tab: 'week',
    rows: [
      { userId: 'a', nick: 'Кіт', place: 1, me: false, points: 9, wins: 4, matches: 7 },
      { userId: 'b', nick: 'Я', place: 2, me: true, points: 5, wins: 1, matches: 3 },
    ],
    linkToCompete: true,
    resetsAt: '2099-01-05T00:00:00Z',
  },
};

async function stubApi(page: Page): Promise<void> {
  for (const [path, json] of Object.entries(API)) {
    await page.route(
      (url) => url.pathname === `/api/${path}`,
      (route) =>
        route.request().method() === 'OPTIONS'
          ? route.fulfill({ status: 204, headers: CORS })
          : route.fulfill({ json, headers: CORS }),
    );
  }
}

for (const { width, height, locale } of [
  { width: 360, height: 640, locale: 'uk' },
  { width: 844, height: 390, locale: 'en' },
  { width: 1440, height: 900, locale: 'uk' },
  { width: 1440, height: 900, locale: 'en' },
] as const) {
  test(`${width}×${height} ${locale}: axe finds nothing on the first launch`, async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({
      viewport: { width, height },
      storageState: { cookies: [], origins: [] },
    });
    try {
      const page = await context.newPage();
      const onboarding = page.getByTestId('onboarding');
      const next = page.getByRole('button', { name: /^(Далі|Next)$/ });
      await page.goto('/');
      await expect(onboarding).toBeVisible({ timeout: 15_000 });
      await expectNoAxeViolations(page, 'language');
      await page
        .getByRole('button', { name: locale === 'uk' ? 'Українська' : 'English', exact: true })
        .click();
      await expect(page.getByTestId('birth-month')).toBeVisible();
      await expectNoAxeViolations(page, 'age');
      await page.getByTestId('birth-month').selectOption('3');
      await page.getByTestId('birth-year').selectOption('2000');
      await next.click();
      await expect(page.getByTestId('nick')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expectNoAxeViolations(page, 'nick');
    } finally {
      await context.close();
    }
  });

  test(`${width}×${height} ${locale}: axe finds nothing in the menus and the waiting room`, async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ viewport: { width, height } });
    try {
      await context.addInitScript((l) => {
        localStorage.setItem('rl.locale', l);
        localStorage.setItem('rollisle.session', 'e2e-token');
      }, locale);
      const page = await context.newPage();
      await stubApi(page);
      await page.goto('/');
      await expect(page.getByTestId('hub-play').or(page.locator('.hub-side'))).toBeVisible({
        timeout: 15_000,
      });
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('html')).toHaveAttribute('lang', locale);
      await expectNoAxeViolations(page, 'hub');

      for (const [open, shown] of [
        ['open-friends', 'friend'],
        ['open-league', 'league-row'],
        ['open-skins', 'skins-list'],
        ['open-profile', 'goal'],
      ] as const) {
        await page.getByTestId(open).click();
        await expect(page.getByTestId(shown).first()).toBeVisible();
        await expectNoAxeViolations(page, open);
        await page.keyboard.press('Escape');
        await expect(page.getByTestId(shown)).toHaveCount(0);
      }

      await page.getByTestId('open-settings').click();
      await expect(page.getByTestId('settings')).toBeVisible();
      await expectNoAxeViolations(page, 'settings');
      await page.getByTestId('how-to-play').getByRole('button').click();
      await expect(page.locator('.glossary').first()).toBeVisible();
      await expectNoAxeViolations(page, 'how to play');
      await page.keyboard.press('Escape');
      if (await page.getByTestId('settings').isVisible()) await page.keyboard.press('Escape');
      await expect(page.getByTestId('settings')).toHaveCount(0);

      await openPlay(page);
      await expectNoAxeViolations(page, 'ways to play');
      await page.getByRole('button', { name: /^(Створити кімнату|Create a room)$/ }).click();
      await expect(page.getByTestId('room-start')).toBeVisible();
      await page.getByTestId('room-more').locator('summary').click();
      await expectNoAxeViolations(page, 'waiting room');
    } finally {
      await context.close();
    }
  });
}
