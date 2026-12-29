/** The account's API as a player with friends, goals and past matches sees it (the scripted server has no database). */
import type { Page } from '@playwright/test';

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

export async function stubApi(page: Page): Promise<void> {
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
