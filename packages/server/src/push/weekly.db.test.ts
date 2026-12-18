/**
 * #120 decision 4c + #115 decisions 5 and 7 on Postgres: the weekly league summary push from Monday 09:00 local, once
 * a week, only with a card not yet seen and the weekly switch on, after a used day on the next 09:00; and the league
 * points of a finished match for the results line.
 */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { createMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { matchResults, pushPrefs, pushSubscriptions, users } from '../db/schema.ts';
import { leaguePointsOfMatch, summaryOf, summarySeen } from '../meta/league-store.ts';
import { sendPush, type PushPayload } from './push.ts';
import type { PushResult, PushTarget, PushTransport } from './transport.ts';
import { runWeeklyPush, WEEKLY_URL } from './weekly.ts';

let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

class FakePush implements PushTransport {
  readonly sent: { endpoint: string; payload: PushPayload }[] = [];
  async send(t: PushTarget, payload: string): Promise<PushResult> {
    this.sent.push({ endpoint: t.endpoint, payload: JSON.parse(payload) as PushPayload });
    return 'ok';
  }
}

async function user(timeZone = 'Europe/Kyiv'): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    timeZone,
  });
  return id;
}

async function subscribe(userId: string): Promise<string> {
  const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
  await h.db
    .insert(pushSubscriptions)
    .values({ userId, endpoint, p256dh: 'B'.padEnd(87, 'A'), auth: 'a'.padEnd(22, 'b') });
  return endpoint;
}

async function match(): Promise<string> {
  const matchId = randomUUID();
  await createMatch(h.db, {
    id: matchId,
    code: null,
    seats: 4,
    settings: { seats: 4, limitMin: 40 },
    ownerMachine: 'm-weekly',
    leaseUntil: new Date(Date.now() + 60_000),
    engineVersion: ENGINE_VERSION,
    serverBuild: 'test',
    protocolVersion: PROTOCOL_VERSION,
  });
  return matchId;
}

async function result(
  matchId: string,
  seat: number,
  userId: string | null,
  points: number | null,
  finishedAt: Date,
): Promise<void> {
  await h.db.insert(matchResults).values({
    matchId,
    seat,
    userId,
    place: seat + 1,
    xp: 100,
    xpBreakdown: {},
    countedWin: seat === 0,
    countedProgress: userId !== null,
    leagueEligible: points !== null,
    leaguePoints: points,
    finishedAt,
    facts: {},
  });
}

// 2031-06-02 is a Monday; Kyiv is UTC+3 in June.
const LAST_WEEK = new Date('2031-05-28T15:00:00Z');
const MON_0930 = new Date('2031-06-02T06:30:00Z');
const MON_0800 = new Date('2031-06-02T05:00:00Z');
const TUE_0930 = new Date('2031-06-03T06:30:00Z');
const WED_1200 = new Date('2031-06-04T09:00:00Z');

/** A subscribed Kyiv player with one league match (2 points) last week. */
async function leaguePlayer(): Promise<{ id: string; endpoint: string }> {
  const id = await user();
  const endpoint = await subscribe(id);
  await result(await match(), 1, id, 2, LAST_WEEK);
  return { id, endpoint };
}

const pushesTo = (push: FakePush, endpoint: string) =>
  push.sent.filter((s) => s.endpoint === endpoint).map((s) => s.payload);

describe('weekly league summary push (#120 decision 4c)', () => {
  it('Monday from 09:00 local, once a week, with no text and the league as the target', async () => {
    const p = await leaguePlayer();
    const push = new FakePush();
    await runWeeklyPush(h.db, push, MON_0800);
    expect(pushesTo(push, p.endpoint)).toEqual([]);

    const out = await runWeeklyPush(h.db, push, MON_0930);
    expect(out.get(p.id)).toEqual({ kind: 'sent', browsers: 1 });
    expect(pushesTo(push, p.endpoint)).toEqual([{ kind: 'weekly', nick: null, url: WEEKLY_URL }]);

    await runWeeklyPush(h.db, push, TUE_0930);
    await runWeeklyPush(h.db, push, WED_1200);
    expect(pushesTo(push, p.endpoint)).toHaveLength(1);
  });

  it('a day already used holds it until the next 09:00', async () => {
    const p = await leaguePlayer();
    const push = new FakePush();
    const invite: PushPayload = { kind: 'friendInvite', nick: 'Оля', url: '/r/ABCD12' };
    expect(await sendPush(h.db, push, p.id, invite, MON_0800)).toMatchObject({ kind: 'drop' });
    expect(await sendPush(h.db, push, p.id, invite, MON_0930)).toEqual({
      kind: 'sent',
      browsers: 1,
    });
    const held = await runWeeklyPush(h.db, push, new Date(MON_0930.getTime() + 60_000));
    expect(held.get(p.id)?.kind).toBe('later');
    await runWeeklyPush(h.db, push, TUE_0930);
    expect(pushesTo(push, p.endpoint).map((x) => x.kind)).toEqual(['friendInvite', 'weekly']);
  });

  it('nothing without a league match last week, with the switch off, or once the card was seen', async () => {
    const push = new FakePush();
    const noLeague = await user();
    const noLeagueEp = await subscribe(noLeague);
    await result(await match(), 1, noLeague, null, LAST_WEEK);
    const thisWeekOnly = await user();
    const thisWeekEp = await subscribe(thisWeekOnly);
    await result(await match(), 0, thisWeekOnly, 3, MON_0800);
    const off = await leaguePlayer();
    await h.db.insert(pushPrefs).values({ userId: off.id, weekly: false });
    const seen = await leaguePlayer();
    const card = await summaryOf(h.db, seen.id, MON_0800);
    expect(card?.points).toBe(2);
    await summarySeen(h.db, seen.id, card?.week ?? '', MON_0800);

    const out = await runWeeklyPush(h.db, push, MON_0930);
    for (const id of [noLeague, thisWeekOnly, off.id, seen.id]) expect(out.has(id)).toBe(false);
    for (const ep of [noLeagueEp, thisWeekEp, off.endpoint, seen.endpoint])
      expect(pushesTo(push, ep)).toEqual([]);
  });

  it('a player in another zone gets it at their own Monday 09:00', async () => {
    const id = await user('America/New_York');
    const endpoint = await subscribe(id);
    await result(await match(), 0, id, 3, LAST_WEEK);
    const push = new FakePush();
    // 09:30 Kyiv = 02:30 New York: quiet there.
    await runWeeklyPush(h.db, push, MON_0930);
    expect(pushesTo(push, endpoint)).toEqual([]);
    // 09:30 New York (UTC-4 in June).
    await runWeeklyPush(h.db, push, new Date('2031-06-02T13:30:00Z'));
    expect(pushesTo(push, endpoint)).toHaveLength(1);
  });
});

describe('league points of a finished match (#115 decision 7)', () => {
  it('null until the meta job wrote the results, then every seat with its points or null', async () => {
    const matchId = await match();
    expect(await leaguePointsOfMatch(h.db, matchId)).toBeNull();
    const a = await user();
    await result(matchId, 0, a, 3, LAST_WEEK);
    await result(matchId, 1, null, null, LAST_WEEK);
    const rows = await leaguePointsOfMatch(h.db, matchId);
    expect(rows?.sort((x, y) => x.seat - y.seat)).toEqual([
      { seat: 0, points: 3 },
      { seat: 1, points: null },
    ]);
  });
});
