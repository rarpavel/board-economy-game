/**
 * Safety audit r1 C2 (D310) on Postgres: a known friend code is not a key. The player changes the code, chooses who
 * may send requests (13–17 default: only people met in a match), open incoming requests have a ceiling, and a fresh
 * guest sends few code requests.
 */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { matchSeats, matches, users } from '../db/schema.ts';
import {
  block,
  changeCode,
  codeOf,
  FRESH_GUEST_REQUESTS,
  incomingOf,
  MAX_OPEN_INCOMING,
  requestsFromOf,
  sendRequest,
} from './friends.ts';

const T0 = new Date('2027-03-01T12:00:00Z');
const HOUR = 60 * 60_000;

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(
  opts: { guestAgeMs?: number; minor?: boolean; requestsFrom?: 'all' | 'played' | 'off' } = {},
): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: opts.guestAgeMs !== undefined,
    createdAt: new Date(T0.getTime() - (opts.guestAgeMs ?? 30 * 24 * HOUR)),
    minorUntil: opts.minor === true ? new Date('2031-01-01') : null,
    friendRequestsFrom: opts.requestsFrom ?? null,
  });
  return id;
}

async function playedTogether(a: string, b: string): Promise<void> {
  const id = randomUUID();
  await h.db.insert(matches).values({
    id,
    status: 'finished',
    ownerMachine: 'm',
    leaseUntil: T0,
    engineVersion: 'x',
    serverBuild: 'dev',
    protocolVersion: 8,
    seats: 2,
    settings: {},
    startedAt: new Date(T0.getTime() - 40 * 24 * HOUR),
    finishedAt: new Date(T0.getTime() - 30 * 24 * HOUR),
  });
  await h.db.insert(matchSeats).values([
    { matchId: id, seat: 0, userId: a },
    { matchId: id, seat: 1, userId: b },
  ]);
}

const byCode = (from: string, code: string) =>
  sendRequest(h.db, from, { source: 'code', code }, T0);

describe('D310: who may send a request', () => {
  it('a blocked 13–17 player gets nothing from new guests that know the code (the audit flow)', async () => {
    const teen = await user({ minor: true });
    const { code } = await codeOf(h.db, teen);
    const bully = await user({ guestAgeMs: 30 * 24 * HOUR });
    await playedTogether(teen, bully);
    expect(await byCode(bully, code)).toEqual({ ok: 'sent' });
    await block(h.db, teen, bully, T0);
    for (let i = 0; i < 5; i++) {
      const fresh = await user({ guestAgeMs: 60_000 });
      expect(await byCode(fresh, code)).toEqual({ refused: 'closed' });
    }
    expect(await incomingOf(h.db, teen, T0)).toEqual([]);
  });

  it('13–17 default is «played»: someone met in a match still gets through', async () => {
    const teen = await user({ minor: true });
    const classmate = await user();
    await playedTogether(teen, classmate);
    expect(await byCode(classmate, (await codeOf(h.db, teen)).code)).toEqual({ ok: 'sent' });
  });

  it('defaults: «played» for 13–17, «all» for adults; a stored choice wins', () => {
    expect(requestsFromOf({ minorUntil: new Date('2031-01-01') }, T0)).toBe('played');
    expect(requestsFromOf({ minorUntil: null }, T0)).toBe('all');
    expect(requestsFromOf({ minorUntil: null, friendRequestsFrom: 'off' }, T0)).toBe('off');
  });

  it('«off» refuses everyone, also people met in a match; the player can still send', async () => {
    const me = await user({ requestsFrom: 'off' });
    const other = await user();
    await playedTogether(me, other);
    expect(await byCode(other, (await codeOf(h.db, me)).code)).toEqual({ refused: 'closed' });
    expect(await byCode(me, (await codeOf(h.db, other)).code)).toEqual({ ok: 'sent' });
    // The other side answering with a request of its own makes them friends: the player asked first.
    expect(await byCode(other, (await codeOf(h.db, me)).code)).toEqual({ ok: 'accepted' });
  });
});

describe('D310: changing the code', () => {
  it('the old code stops working, the new one works', async () => {
    const me = await user();
    const old = (await codeOf(h.db, me)).code;
    const next = await changeCode(h.db, me);
    expect(next).not.toBe(old);
    expect((await codeOf(h.db, me)).code).toBe(next);
    const stranger = await user();
    expect(await byCode(stranger, old)).toEqual({ refused: 'notFound' });
    expect(await byCode(stranger, next)).toEqual({ ok: 'sent' });
  });
});

describe('D310: ceilings', () => {
  it(`at most ${MAX_OPEN_INCOMING} open incoming requests`, async () => {
    const me = await user();
    const { code } = await codeOf(h.db, me);
    for (let i = 0; i < MAX_OPEN_INCOMING; i++)
      expect(await byCode(await user(), code)).toEqual({ ok: 'sent' });
    expect(await byCode(await user(), code)).toEqual({ refused: 'closed' });
    expect(await incomingOf(h.db, me, T0)).toHaveLength(MAX_OPEN_INCOMING);
  });

  it(`a guest younger than a day sends ${FRESH_GUEST_REQUESTS} code requests a day; an older one more`, async () => {
    const fresh = await user({ guestAgeMs: HOUR });
    for (let i = 0; i < FRESH_GUEST_REQUESTS; i++)
      expect(await byCode(fresh, (await codeOf(h.db, await user())).code)).toEqual({ ok: 'sent' });
    expect(await byCode(fresh, (await codeOf(h.db, await user())).code)).toEqual({
      refused: 'limit',
    });
    const older = await user({ guestAgeMs: 2 * 24 * HOUR });
    for (let i = 0; i <= FRESH_GUEST_REQUESTS; i++)
      expect(await byCode(older, (await codeOf(h.db, await user())).code)).toEqual({ ok: 'sent' });
  });

  it("after-game requests do not use up a fresh guest's code requests", async () => {
    const fresh = await user({ guestAgeMs: HOUR });
    for (let i = 0; i < FRESH_GUEST_REQUESTS; i++) {
      const other = await user();
      await playedTogether(fresh, other);
      const [m] = await h.db
        .select({ id: matchSeats.matchId })
        .from(matchSeats)
        .where(eq(matchSeats.userId, other));
      const done = await h.db
        .update(matches)
        .set({ finishedAt: new Date(T0.getTime() - HOUR) })
        .where(eq(matches.id, m?.id ?? ''))
        .returning({ id: matches.id });
      expect(done).toHaveLength(1);
      expect(
        await sendRequest(
          h.db,
          fresh,
          { source: 'after_game', toUserId: other, matchId: m?.id ?? '' },
          T0,
        ),
      ).toEqual({ ok: 'sent' });
    }
    expect(await byCode(fresh, (await codeOf(h.db, await user())).code)).toEqual({ ok: 'sent' });
  });

  it('the column holds only the three choices', async () => {
    const me = await user();
    await expect(
      h.db.update(users).set({ friendRequestsFrom: 'friends' }).where(eq(users.id, me)),
    ).rejects.toThrow();
  });
});
