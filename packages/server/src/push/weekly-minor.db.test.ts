/** Spec 121 decision 6 (§25 З820): the weekly league push never goes to a 13–17 player, and starts once they turn 18. */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { createMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { matchResults, pushPrefs, pushSubscriptions, users } from '../db/schema.ts';
import { sendPush, type PushPayload } from './push.ts';
import type { PushResult, PushTarget, PushTransport } from './transport.ts';
import { runWeeklyPush } from './weekly.ts';

let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

class FakePush implements PushTransport {
  readonly sent: { endpoint: string; kind: string }[] = [];
  async send(t: PushTarget, payload: string): Promise<PushResult> {
    this.sent.push({ endpoint: t.endpoint, kind: (JSON.parse(payload) as PushPayload).kind });
    return 'ok';
  }
}

// 2031-06-02 is a Monday; Kyiv is UTC+3 in June.
const LAST_WEEK = new Date('2031-05-28T15:00:00Z');
const MON_0930 = new Date('2031-06-02T06:30:00Z');

/** A subscribed Kyiv player with league points last week. */
async function leaguePlayer(minorUntil: Date | null): Promise<{ id: string; endpoint: string }> {
  const id = randomUUID();
  const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    timeZone: 'Europe/Kyiv',
    minorUntil,
  });
  await h.db
    .insert(pushSubscriptions)
    .values({ userId: id, endpoint, p256dh: 'B'.padEnd(87, 'A'), auth: 'a'.padEnd(22, 'b') });
  const matchId = randomUUID();
  await createMatch(h.db, {
    id: matchId,
    code: null,
    seats: 4,
    settings: { seats: 4, limitMin: 40 },
    ownerMachine: 'm-weekly-minor',
    leaseUntil: new Date(Date.now() + 60_000),
    engineVersion: ENGINE_VERSION,
    serverBuild: 'test',
    protocolVersion: PROTOCOL_VERSION,
  });
  await h.db.insert(matchResults).values({
    matchId,
    seat: 1,
    userId: id,
    place: 2,
    xp: 100,
    xpBreakdown: {},
    countedWin: false,
    countedProgress: true,
    leagueEligible: true,
    leaguePoints: 2,
    finishedAt: LAST_WEEK,
    facts: {},
  });
  return { id, endpoint };
}

it('13–17 get no weekly push even with the switch on; the same player gets it after turning 18', async () => {
  const teen = await leaguePlayer(new Date('2031-07-01T00:00:00Z'));
  await h.db.insert(pushPrefs).values({ userId: teen.id, weekly: true });
  const grown = await leaguePlayer(new Date('2031-06-01T00:00:00Z'));
  const adult = await leaguePlayer(null);
  const push = new FakePush();
  const out = await runWeeklyPush(h.db, push, MON_0930);
  expect(out.has(teen.id)).toBe(false);
  expect(push.sent.filter((s) => s.endpoint === teen.endpoint)).toEqual([]);
  for (const p of [grown, adult]) expect(out.get(p.id)).toEqual({ kind: 'sent', browsers: 1 });

  // Friends' invites are not a nudge: the player asked for them and they still come.
  const invite: PushPayload = { kind: 'friendInvite', nick: null, url: '/r/ABCD12' };
  expect(await sendPush(h.db, push, teen.id, invite, MON_0930)).toEqual({
    kind: 'sent',
    browsers: 1,
  });

  await h.db
    .update(users)
    .set({ minorUntil: new Date('2031-06-01T00:00:00Z') })
    .where(eq(users.id, teen.id));
  const nextDay = new Date(MON_0930.getTime() + 86_400_000);
  expect((await runWeeklyPush(h.db, push, nextDay)).get(teen.id)?.kind).toBe('sent');
});
