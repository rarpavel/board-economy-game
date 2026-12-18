/** #110 on Postgres: requests, limits, block and report, status, recent players, merge and delete steps. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import {
  blocks,
  friendRequests,
  friendships,
  matchSeats,
  matches,
  reports,
  users,
} from '../db/schema.ts';
import { deleteUsersIn } from '../accounts/delete.ts';
import { mergeGuestInto } from '../accounts/merge.ts';
import { RULES } from '../retention/rules.ts';
import {
  areFriends,
  block,
  blockedAmong,
  codeOf,
  decide,
  DECLINE_COOLDOWN_MS,
  friendsOf,
  incomingOf,
  recentPlayers,
  REQUEST_TTL_MS,
  report,
  sendRequest,
  statusOf,
  touch,
} from './friends.ts';
import { closeReport, openReports, resetNick } from './moderation.ts';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const T0 = new Date('2027-03-01T12:00:00Z');
const at = (ms: number): Date => new Date(T0.getTime() + ms);

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(opts: { anonymous?: boolean; nick?: string } = {}): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: opts.nick ?? 'p',
    email: `${id}@example.invalid`,
    nick: opts.nick ?? `p${id.slice(0, 4)}`,
    isAnonymous: opts.anonymous ?? false,
  });
  return id;
}

async function match(
  ids: readonly string[],
  status: 'finished' | 'playing',
  end: Date,
): Promise<string> {
  const id = randomUUID();
  await h.db.insert(matches).values({
    id,
    status,
    ownerMachine: 'm',
    leaseUntil: end,
    engineVersion: 'x',
    serverBuild: 'dev',
    protocolVersion: 8,
    seats: ids.length,
    settings: {},
    startedAt: new Date(end.getTime() - 30 * MIN),
    finishedAt: status === 'finished' ? end : null,
  });
  await h.db.insert(matchSeats).values(ids.map((userId, seat) => ({ matchId: id, seat, userId })));
  return id;
}

const byCode = async (from: string, to: string, now = T0) =>
  sendRequest(h.db, from, { source: 'code', code: (await codeOf(h.db, to)).code }, now);
const openId = async (from: string, to: string): Promise<string> => {
  const [r] = (await incomingOf(h.db, to, T0)).filter((x) => x.fromUserId === from);
  if (r === undefined) throw new Error('no open request');
  return r.id;
};

describe('codes', () => {
  it('drawn once, 6 characters, tag 0–9999; lowercase input finds it', async () => {
    const a = await user();
    const first = await codeOf(h.db, a);
    expect(first.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(first.tag).toBeGreaterThanOrEqual(0);
    expect(first.tag).toBeLessThan(10_000);
    expect(await codeOf(h.db, a)).toEqual(first);
    const b = await user();
    expect(
      await sendRequest(h.db, b, { source: 'link', code: ` ${first.code.toLowerCase()} ` }, T0),
    ).toEqual({ ok: 'sent' });
  });

  it('refuses own code and unknown codes', async () => {
    const a = await user();
    expect(await byCode(a, a)).toEqual({ refused: 'ownCode' });
    expect(await sendRequest(h.db, a, { source: 'code', code: 'ZZZZZZZ' }, T0)).toEqual({
      refused: 'notFound',
    });
  });
});

describe('requests (D183)', () => {
  it('friends only after accept; an open request is not sent twice', async () => {
    const a = await user();
    const b = await user();
    expect(await byCode(a, b)).toEqual({ ok: 'sent' });
    expect(await areFriends(h.db, a, b)).toBe(false);
    expect(await byCode(a, b)).toEqual({ refused: 'requestOpen' });
    expect(await decide(h.db, a, await openId(a, b), true, T0)).toBe(false); // only the addressee decides
    expect(await decide(h.db, b, await openId(a, b), true, T0)).toBe(true);
    expect(await areFriends(h.db, a, b)).toBe(true);
    expect(await byCode(a, b)).toEqual({ refused: 'alreadyFriends' });
    expect((await friendsOf(h.db, a, T0)).map((f) => f.userId)).toEqual([b]);
  });

  it('crossing requests accept both at once', async () => {
    const a = await user();
    const b = await user();
    await byCode(a, b);
    expect(await byCode(b, a)).toEqual({ ok: 'accepted' });
    expect(await areFriends(h.db, a, b)).toBe(true);
    expect(await incomingOf(h.db, a, T0)).toEqual([]);
    expect(await incomingOf(h.db, b, T0)).toEqual([]);
  });

  it('the 21st request in a rolling day is refused', async () => {
    const a = await user();
    for (let i = 0; i < 20; i++)
      expect(await byCode(a, await user(), at(i * MIN))).toEqual({ ok: 'sent' });
    expect(await byCode(a, await user(), at(30 * MIN))).toEqual({ refused: 'limit' });
    expect(await byCode(a, await user(), at(DAY + MIN))).toEqual({ ok: 'sent' });
  });

  it('after a decline the same person waits 14 days, silently', async () => {
    const a = await user();
    const b = await user();
    await byCode(a, b);
    await decide(h.db, b, await openId(a, b), false, T0);
    expect(await byCode(a, b, at(DAY))).toEqual({ ok: 'sent' });
    expect(await incomingOf(h.db, b, at(DAY))).toEqual([]);
    expect(await byCode(a, b, at(DECLINE_COOLDOWN_MS + 2 * DAY))).toEqual({ ok: 'sent' });
    expect(await incomingOf(h.db, b, at(DECLINE_COOLDOWN_MS + 2 * DAY))).toHaveLength(1);
  });

  it('a request expires after 14 days and a new one can go', async () => {
    const a = await user();
    const b = await user();
    await byCode(a, b);
    const later = at(REQUEST_TTL_MS + MIN);
    expect(await incomingOf(h.db, b, later)).toEqual([]);
    expect(await byCode(a, b, later)).toEqual({ ok: 'sent' });
    const rows = await h.db.select().from(friendRequests).where(eq(friendRequests.fromUser, a));
    expect(rows.map((r) => r.result).sort()).toEqual(['expired', null]);
  });

  it('after a match: both seated, ended ≤ 7 days ago', async () => {
    const a = await user();
    const b = await user();
    const c = await user();
    const m = await match([a, b], 'finished', T0);
    const req = (from: string, to: string, now: Date) =>
      sendRequest(h.db, from, { source: 'after_game', toUserId: to, matchId: m }, now);
    expect(await req(a, c, T0)).toEqual({ refused: 'notShared' });
    expect(await req(a, b, at(8 * DAY))).toEqual({ refused: 'notShared' });
    expect(await req(a, b, at(DAY))).toEqual({ ok: 'sent' });
  });
});

describe('block and report (decision 5)', () => {
  it('removes friendship and requests; a code request then looks like an unknown code, both ways', async () => {
    const a = await user();
    const b = await user();
    const c = await user();
    await byCode(a, b);
    await byCode(b, a);
    await byCode(c, a);
    await block(h.db, a, b, T0);
    expect(await areFriends(h.db, a, b)).toBe(false);
    expect(await byCode(b, a)).toEqual({ refused: 'notFound' });
    expect(await byCode(a, b)).toEqual({ refused: 'notFound' });
    await block(h.db, a, c, T0);
    expect(await incomingOf(h.db, a, T0)).toEqual([]);
    expect((await blockedAmong(h.db, b, [a, c])).sort()).toEqual([a]);
    expect(await blockedAmong(h.db, a, [b, c])).toHaveLength(2);
  });

  it('report keeps the nick; the moderation tools list, rename and close', async () => {
    const a = await user();
    const b = await user({ nick: 'Bad Nick' });
    expect(await report(h.db, a, b, 'nick', null, T0)).toBe(true);
    expect(await report(h.db, a, a, 'nick', null, T0)).toBe(false);
    const open = (await openReports(h.db)).filter((r) => r.targetUser === b);
    expect(open).toMatchObject([{ kind: 'nick', targetNick: 'Bad Nick' }]);
    const nick = await resetNick(h.db, b);
    expect(nick).not.toBe('Bad Nick');
    const [u] = await h.db.select().from(users).where(eq(users.id, b));
    expect(u?.nick).toBe(nick);
    expect(u?.name).toBe(nick);
    expect((await openReports(h.db)).find((r) => r.targetUser === b)?.currentNick).toBe(nick);
    expect(await closeReport(h.db, open[0]?.id ?? '', 'actioned', T0)).toBe(true);
    expect((await openReports(h.db)).some((r) => r.targetUser === b)).toBe(false);
  });
});

describe('status (decision 6)', () => {
  it('online, in a match, last seen, hidden', async () => {
    const a = await user();
    const b = await user();
    await byCode(a, b);
    await byCode(b, a);
    await touch(h.db, b, T0);
    const status = async (now: Date) => (await friendsOf(h.db, a, now))[0]?.status;
    expect(await status(at(MIN))).toEqual({ kind: 'online' });
    expect(await status(at(3 * DAY))).toEqual({ kind: 'lastSeen', days: 3 });
    await match([b, await user()], 'playing', at(10 * MIN));
    expect(await status(at(25 * MIN))).toEqual({ kind: 'inMatch', minutes: 45 });
    await h.db.update(users).set({ showOnline: false }).where(eq(users.id, b));
    expect(await status(at(MIN))).toEqual({ kind: 'hidden' });
  });

  it('touch writes at most once a minute, so an active player stays online', async () => {
    const a = await user();
    await touch(h.db, a, T0);
    await touch(h.db, a, at(MIN / 2));
    const seen = async () =>
      (await h.db.select().from(users).where(eq(users.id, a)))[0]?.lastSeenAt?.getTime();
    expect(await seen()).toBe(T0.getTime());
    await touch(h.db, a, at(MIN + 1));
    expect(await seen()).toBe(T0.getTime() + MIN + 1);
    expect(statusOf({ showOnline: true, lastSeenAt: null }, null, T0)).toEqual({ kind: 'hidden' });
  });
});

describe('recent players (decision 8)', () => {
  it('humans of the last 10 matches without friends and blocks; after-game only within 7 days', async () => {
    const me = await user();
    const friend = await user();
    const blocked = await user();
    const old = await user();
    const fresh = await user();
    await byCode(me, friend);
    await byCode(friend, me);
    await block(h.db, blocked, me, T0);
    await match([me, old], 'finished', at(-20 * DAY));
    await match([me, friend, blocked, fresh], 'finished', at(-DAY));
    const list = await recentPlayers(h.db, me, T0);
    expect(list.map((p) => p.userId)).toEqual([fresh, old]);
    expect(list[0]?.matchId).not.toBeNull();
    expect(list[1]?.matchId).toBeNull();
  });
});

describe('merge and delete (decision 10)', () => {
  it('merge: union of friendships and blocks (a block wins), requests follow, nothing between the two', async () => {
    const account = await user();
    const guest = await user({ anonymous: true });
    const x = await user();
    const y = await user();
    const z = await user();
    await byCode(guest, x);
    await byCode(x, guest); // guest ↔ x friends
    await byCode(guest, account);
    await byCode(account, guest); // guest ↔ account friends: dropped
    await byCode(y, guest); // open request y → guest
    await block(h.db, guest, z, T0);
    await byCode(account, x, T0);
    await byCode(x, account, T0); // account ↔ x already friends
    await block(h.db, account, y, at(MIN)); // account blocks y
    expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
    expect((await friendsOf(h.db, account, T0)).map((f) => f.userId)).toEqual([x]);
    expect(await blockedAmong(h.db, account, [x, y, z])).toEqual(expect.arrayContaining([y, z]));
    const fromY = await h.db.select().from(friendRequests).where(eq(friendRequests.fromUser, y));
    expect(fromY.every((r) => r.toUser === account)).toBe(true);
    expect(
      await h.db.select().from(friendRequests).where(eq(friendRequests.fromUser, guest)),
    ).toEqual([]);
  });

  it('delete: friendships, requests and blocks go; reports stay without the reporter', async () => {
    const a = await user();
    const b = await user();
    await byCode(a, b);
    await byCode(b, a);
    await block(h.db, a, await user(), T0);
    await report(h.db, a, b, 'nick', null, T0);
    await h.db.transaction((tx) => deleteUsersIn(tx, [a]));
    expect(await friendsOf(h.db, b, T0)).toEqual([]);
    expect(await h.db.select().from(blocks).where(eq(blocks.blocker, a))).toEqual([]);
    expect(await h.db.select().from(friendships).where(eq(friendships.userHi, a))).toEqual([]);
    const [r] = await h.db.select().from(reports).where(eq(reports.targetUser, b));
    expect(r?.reporter).toBeNull();
  });
});

describe('retention', () => {
  it('closed requests go 30 days after the decision, closed reports after 12 months', async () => {
    const requests = RULES.find((r) => r.name === 'closedFriendRequests');
    const reportRule = RULES.find((r) => r.name === 'closedReports');
    if (requests === undefined || reportRule === undefined) throw new Error('rules missing');
    const a = await user();
    const b = await user();
    await byCode(a, b);
    await decide(h.db, b, await openId(a, b), false, T0);
    const far = at(31 * DAY);
    expect(await requests.count(h.db, far)).toBeGreaterThanOrEqual(1);
    await requests.deleteBatch(h.db, far, 10_000);
    expect(await h.db.select().from(friendRequests).where(eq(friendRequests.fromUser, a))).toEqual(
      [],
    );
    await report(h.db, a, b, 'request', null, T0);
    const [rep] = await h.db.select().from(reports).where(eq(reports.reporter, a));
    await closeReport(h.db, rep?.id ?? '', 'dismissed', T0);
    // 2028 is a leap year: T0 + 366 days is exactly 12 months later, still kept.
    await reportRule.deleteBatch(h.db, at(367 * DAY), 10_000);
    expect(await h.db.select().from(reports).where(eq(reports.reporter, a))).toEqual([]);
  });
});

describe('review fixes', () => {
  it('a seat in a live room counts as online; a minor is hidden whatever the setting', async () => {
    const a = await user();
    const b = await user();
    await byCode(a, b);
    await byCode(b, a);
    await touch(h.db, b, T0);
    const far = at(3 * DAY);
    expect((await friendsOf(h.db, a, far, (id) => id === b))[0]?.status).toEqual({
      kind: 'online',
    });
    await h.db
      .update(users)
      .set({ minorUntil: at(365 * DAY) })
      .where(eq(users.id, b));
    expect((await friendsOf(h.db, a, far, (id) => id === b))[0]?.status).toEqual({
      kind: 'hidden',
    });
  });

  it('retries during the 14 days do not restart them', async () => {
    const a = await user();
    const b = await user();
    await byCode(a, b);
    await decide(h.db, b, await openId(a, b), false, T0);
    expect(await byCode(a, b, at(13 * DAY))).toEqual({ ok: 'sent' });
    expect(await byCode(a, b, at(15 * DAY))).toEqual({ ok: 'sent' });
    expect(await incomingOf(h.db, b, at(15 * DAY))).toHaveLength(1);
  });

  it('at the daily limit a crossing request still accepts', async () => {
    const a = await user();
    const b = await user();
    for (let i = 0; i < 20; i++) await byCode(a, await user(), at(i * MIN));
    await byCode(b, a, at(21 * MIN));
    expect(await byCode(a, b, at(22 * MIN))).toEqual({ ok: 'accepted' });
  });

  it('accepting a request across a block makes no friendship', async () => {
    const a = await user();
    const b = await user();
    await byCode(a, b);
    const id = await openId(a, b);
    await h.db.insert(blocks).values({ blocker: b, blocked: a, createdAt: T0 });
    expect(await decide(h.db, b, id, true, T0)).toBe(false);
    expect(await areFriends(h.db, a, b)).toBe(false);
  });

  it('merge: requests across a block are cancelled, reports follow, a minor guest turns status off', async () => {
    const account = await user();
    const guest = await user({ anonymous: true });
    const x = await user();
    await block(h.db, x, account, T0);
    await byCode(guest, x);
    await report(h.db, x, guest, 'nick', null, T0);
    await h.db
      .update(users)
      .set({ minorUntil: new Date(Date.now() + 365 * DAY) })
      .where(eq(users.id, guest));
    expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
    expect(await incomingOf(h.db, x, T0)).toEqual([]);
    const [r] = await h.db.select().from(reports).where(eq(reports.reporter, x));
    expect(r?.targetUser).toBe(account);
    const [u] = await h.db.select().from(users).where(eq(users.id, account));
    expect(u?.showOnline).toBe(false);
  });

  it('merge: two open requests in opposite directions keep the older one', async () => {
    const account = await user();
    const guest = await user({ anonymous: true });
    const x = await user();
    await byCode(x, account, T0);
    await byCode(guest, x, at(MIN));
    expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
    expect((await incomingOf(h.db, account, at(2 * MIN))).map((i) => i.fromUserId)).toEqual([x]);
    expect(await incomingOf(h.db, x, at(2 * MIN))).toEqual([]);
  });

  it('two identical requests at once: one goes, the other is «already open»', async () => {
    const a = await user();
    const b = await user();
    const code = (await codeOf(h.db, b)).code;
    const both = await Promise.all([
      sendRequest(h.db, a, { source: 'code', code }, T0),
      sendRequest(h.db, a, { source: 'code', code }, T0),
    ]);
    expect(both).toEqual(expect.arrayContaining([{ ok: 'sent' }]));
    expect(await incomingOf(h.db, b, T0)).toHaveLength(1);
  });
});
