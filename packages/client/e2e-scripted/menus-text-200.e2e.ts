/**
 * WCAG 1.4.4 and 1.4.10 (issue 108, spec §25 З773): on a 360 px phone no menu is wider than the screen, at the
 * usual text size and at 200 %, where no word lies over its neighbour either. The scripted server has no database, so the account's API is stubbed with page.route.
 */
import { expect, test, type Page } from '@playwright/test';
import { openPlay } from '../e2e/hub.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE',
};

const MATCH = '0b7f4d6e-3a52-4c1e-9f0a-6d2b8c4e1a77';

/** What `GET` answers, by the path after /api/: long nicks and large numbers, so every row is at its widest. */
const API: Readonly<Record<string, unknown>> = {
  me: { policy: { nudges: true } },
  inbox: { requests: [], invites: [] },
  items: { owned: [], wanted: [] },
  'profile/appearance': { appearance: {} },
  'profile/progress': { level: 14, stars: 2, xp: 1320, next: 2400, xpTotal: 21120 },
  'profile/stats': { matches: 1240, wins: 318, role: 'auctioneer', rents: 4100, topRent: 1950 },
  'profile/matches': {
    matches: [
      { matchId: MATCH, place: 1, xp: 120, people: 3, finishedAt: '2026-12-20T18:00:00Z' },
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
      { userId: 'u1', nick: 'Найдовшийнік1234', tag: 1234, status: { kind: 'lastSeen', days: 2 } },
      { userId: 'u2', nick: 'WWWWWWWWWWWWWWWW', tag: 7, status: { kind: 'online' } },
    ],
    incoming: [{ id: MATCH, fromUserId: 'u3', nick: 'Шшшшшшшшшшшшшшшш', tag: 9 }],
    blocked: [{ userId: 'u4', nick: 'Щщщщщщщщщщщщщщщщ', tag: 11 }],
  },
  'friends/recent': {
    players: [{ userId: 'u5', nick: 'Жжжжжжжжжжжжжжжж', tag: 12, matchId: MATCH }],
  },
  league: {
    tab: 'week',
    rows: [
      {
        userId: 'a',
        nick: 'WWWWWWWWWWWWWWWW',
        place: 1,
        me: false,
        points: 912,
        wins: 41,
        matches: 72,
      },
      {
        userId: 'b',
        nick: 'Шшшшшшшшшшшшшшшш',
        place: 2,
        me: true,
        points: 540,
        wins: 12,
        matches: 30,
      },
    ],
    linkToCompete: true,
    resetsAt: '2099-01-05T00:00:00Z',
  },
};

async function stubApi(page: Page, guest: boolean): Promise<void> {
  const user = {
    isAnonymous: guest,
    nick: 'WWWWWWWWWWWWWWWW',
    email: 'a.rather.long.address@some-example-domain.com',
    finishedMatches: 12,
  };
  for (const [path, json] of Object.entries({ ...API, 'auth/get-session': { user } }))
    await page.route(
      (url) => url.pathname === `/api/${path}`,
      (route) =>
        route.request().method() === 'OPTIONS'
          ? route.fulfill({ status: 204, headers: CORS })
          : route.fulfill({ json, headers: CORS }),
    );
}

/** What sticks out of the screen sideways, or scrolls sideways where the page does not mean it to. */
async function expectFits(page: Page, screen: string): Promise<void> {
  const wide = await page.evaluate(() => {
    // Not innerWidth: a phone widens it to a page that does not fit.
    const w = screen.width;
    // At the usual size a nick may end in «…».
    const large = 'textLarge' in document.documentElement.dataset;
    const out: string[] = [];
    const name = (e: Element): string =>
      `${e.tagName.toLowerCase()}.${[...e.classList].join('.')} «${(e.textContent ?? '').trim().slice(0, 30)}»`;
    for (const e of document.querySelectorAll<HTMLElement>('body, body *')) {
      const style = getComputedStyle(e);
      if (
        e.clientWidth > 0 &&
        e.scrollWidth > e.clientWidth + 1 &&
        (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
        e.scrollHeight > e.clientHeight
      )
        out.push(`scrolls sideways by ${e.scrollWidth - e.clientWidth}: ${name(e)}`);
      // Text wider than its own box lies over its neighbour, unless the box cuts it with an ellipsis.
      const text = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());
      if (
        large &&
        text &&
        e.clientWidth > 1 &&
        e.scrollWidth > e.clientWidth + 1 &&
        e.checkVisibility()
      )
        out.push(`text ${e.scrollWidth} px in ${e.clientWidth} px: ${name(e)}`);
      const box = e.getBoundingClientRect();
      if (e instanceof SVGElement) continue;
      if (box.width > 0 && box.height > 0 && e.checkVisibility() && box.right > w + 1) {
        let clip = e.parentElement;
        while (clip !== null && !/auto|scroll|hidden|clip/.test(getComputedStyle(clip).overflowX))
          clip = clip.parentElement;
        const meant = clip !== null && clip.getBoundingClientRect().right <= w + 1;
        if (!meant || getComputedStyle(clip as Element).overflowY === 'auto')
          out.push(`ends at ${Math.round(box.right)}: ${name(e)}`);
      }
    }
    if (document.documentElement.scrollWidth > w)
      out.unshift(`the page is ${document.documentElement.scrollWidth} px wide`);
    return out;
  });
  expect.soft(wide, screen).toEqual([]);
}

for (const [locale, scale] of [
  ['uk', 200],
  ['en', 200],
  ['uk', 100],
] as const)
  test(`360×640 ${locale} at ${scale} %: no menu is wider than the screen`, async ({ browser }) => {
    test.setTimeout(90_000);
    const context = await browser.newContext({
      viewport: { width: 360, height: 640 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      await context.addInitScript(
        ([l, s]) => {
          localStorage.setItem('rl.locale', l);
          localStorage.setItem('rl.textScale', String(s));
          localStorage.setItem('rollisle.session', 'e2e-token');
        },
        [locale, scale] as const,
      );
      const page = await context.newPage();
      await stubApi(page, locale === 'en');
      await page.goto('/');
      await expect(page.getByTestId('hub-play')).toBeVisible({ timeout: 15_000 });
      await page.evaluate(() => document.fonts.ready);
      await expectFits(page, 'hub');
      for (const [open, shown] of [
        ['open-friends', 'friend'],
        ['open-league', 'league-row'],
        ['open-skins', 'skins-list'],
        ['open-profile', 'stats'],
      ] as const) {
        await page.getByTestId(open).click();
        await expect(page.getByTestId(shown).first()).toBeVisible();
        if (open === 'open-profile' && locale === 'uk')
          await expect(page.getByTestId('account-email')).toBeVisible();
        await expectFits(page, open);
        await page.keyboard.press('Escape');
        await expect(page.getByTestId(shown)).toHaveCount(0);
      }
      await page.getByTestId('open-settings').click();
      await expect(page.getByTestId('settings')).toBeVisible();
      await expectFits(page, 'settings');
      await page.getByTestId('how-to-play').getByRole('button').click();
      await expect(page.locator('.glossary').first()).toBeVisible();
      await expectFits(page, 'how to play');
      await page.keyboard.press('Escape');
      if (await page.getByTestId('settings').isVisible()) await page.keyboard.press('Escape');
      await expect(page.getByTestId('settings')).toHaveCount(0);
      await openPlay(page);
      await expectFits(page, 'ways to play');
      await page.getByRole('button', { name: /^(Створити кімнату|Create a room)$/ }).click();
      await expect(page.getByTestId('room-start')).toBeVisible();
      await expect(page.getByTestId('room-friends')).toBeVisible();
      await expectFits(page, 'waiting room, folded');
      await page.getByTestId('room-more').locator('summary').click();
      await expectFits(page, 'waiting room');
    } finally {
      await context.close();
    }
  });
