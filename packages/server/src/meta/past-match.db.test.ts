/** Spec §25 З750 on Postgres: a past match opens for its own players only, with the names the match showed. */
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { deleteUsersIn } from '../accounts/delete.ts';
import { minorAlias } from '../accounts/minor-alias.ts';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { appendActions, createMatch, finishMatch, startMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { blocks, matchResults, users } from '../db/schema.ts';
import { recentPlayers } from '../friends/friends.ts';
import { playOut } from '../play-out.test-util.ts';
import { catalogueOf, SHOP_ITEMS } from '../shop/catalogue.ts';
import { handleShop } from '../shop/http.ts';
import { pastMatchOf, type PastSeat } from './past-match.ts';
import { runNextMetaJob } from './worker.ts';

const MACHINE = 'm-past';
const DAY = 86_400_000;
let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  await h.db.execute(sql`update meta_jobs set status = 'done' where status = 'pending'`);
});
afterAll(async () => {
  await h.close();
});

async function account(nick: string, minorUntil: Date | null = null): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick,
    isAnonymous: false,
    minorUntil,
  });
  return id;
}

/** A finished match of `me` (seat 0) and `other` (seat 1) with two bots. */
async function played(
  me: string,
  other: string,
  extra: { readonly aliasScope?: string; readonly skin?: string; readonly count?: boolean } = {},
): Promise<string> {
  const m = playOut(31);
  const id = randomUUID();
  await createMatch(h.db, {
    id,
    code: null,
    seats: 4,
    settings: {
      seats: 4,
      limitMin: 40,
      ...(extra.skin === undefined ? {} : { skin: extra.skin }),
    },
    ownerMachine: MACHINE,
    leaseUntil: new Date(Date.now() + 60_000),
    engineVersion: ENGINE_VERSION,
    serverBuild: 'test',
    protocolVersion: PROTOCOL_VERSION,
    aliasScope: extra.aliasScope ?? null,
  });
  await startMatch(
    h.db,
    id,
    [
      { seat: 0, userId: me, tokenHash: null, botLevel: null },
      { seat: 1, userId: other, tokenHash: null, botLevel: null },
      { seat: 2, userId: null, tokenHash: null, botLevel: 'easy' },
      { seat: 3, userId: null, tokenHash: null, botLevel: 'easy' },
    ],
    new Date(),
  );
  await appendActions(h.db, id, MACHINE, 0, m.journal, {
    seq: m.state.seq,
    state: m.state,
    room: { v: 1, clockMs: 45 * 60_000 },
  });
  await finishMatch(h.db, id, MACHINE, 'finished', new Date());
  if (extra.count !== false) expect(await runNextMetaJob(h.db)).toBe(id);
  return id;
}

async function seatOf(me: string, matchId: string, seat: number): Promise<PastSeat | undefined> {
  return (await pastMatchOf(h.db, me, matchId))?.seats.find((s) => s.seat === seat);
}

describe('a past match (З750)', () => {
  it('its player gets the places, names, field and story; nobody else gets anything', async () => {
    const [me, other] = [await account('Оля'), await account('Марко')];
    const id = await played(me, other, { skin: 'skin.island' });
    const past = await pastMatchOf(h.db, me, id);
    expect(past?.skin).toBe('skin.island');
    expect(past?.seats.map((s) => s.place)).toEqual([1, 2, 3, 4]);
    const by = Object.fromEntries((past?.seats ?? []).map((s) => [s.seat, [s.who, s.nick]]));
    expect(by).toEqual({
      0: ['you', null],
      1: ['player', 'Марко'],
      2: ['bot', null],
      3: ['bot', null],
    });
    expect(past?.story?.seats).toHaveLength(4);
    expect(JSON.stringify(past)).not.toContain(me);
    expect(JSON.stringify(past)).not.toContain(other);
    expect(Object.keys(past?.seats[0] ?? {}).sort()).toEqual(['nick', 'place', 'seat', 'who']);
    expect(await pastMatchOf(h.db, await account('Чужий'), id)).toBeNull();
    expect(await pastMatchOf(h.db, me, randomUUID())).toBeNull();
  });

  it('nothing before the match is counted; a match counted before З640 has no story', async () => {
    const [me, other] = [await account('Оля'), await account('Марко')];
    const id = await played(me, other, { count: false });
    expect(await pastMatchOf(h.db, me, id)).toBeNull();
    expect(await runNextMetaJob(h.db)).toBe(id);
    await h.db
      .update(matchResults)
      .set({ facts: sql`${matchResults.facts} - 'story'` })
      .where(eq(matchResults.matchId, id));
    const past = await pastMatchOf(h.db, me, id);
    expect(past?.story).toBeNull();
    expect(past?.skin).toBe('skin.ua');
    expect(past?.seats).toHaveLength(4);
  });

  it('a 13–17 player keeps the alias of that match, also after turning 18 and in a rematch', async () => {
    const teen = await account('Справжній', new Date(Date.now() + 400 * DAY));
    const me = await account('Оля');
    const id = await played(me, teen);
    const alias = minorAlias(teen, id, 'uk').nick;
    expect((await seatOf(me, id, 1))?.nick).toBe(alias);
    const scope = randomUUID();
    const rematch = await played(me, teen, { aliasScope: scope });
    expect((await seatOf(me, rematch, 1))?.nick).toBe(minorAlias(teen, scope, 'uk').nick);
    // Turned 18 since: the match started long before.
    await h.db.execute(
      sql`update matches set created_at = now() - interval '90 days' where id = ${id}`,
    );
    await h.db
      .update(users)
      .set({ minorUntil: new Date(Date.now() - 30 * DAY) })
      .where(eq(users.id, teen));
    expect((await seatOf(me, id, 1))?.nick).toBe(alias);
    // «Недавні гравці» names the latest shared match (the rematch, also begun before the birthday) the same way.
    await h.db.execute(
      sql`update matches set created_at = now() - interval '89 days' where id = ${rematch}`,
    );
    expect((await recentPlayers(h.db, me, new Date())).map((p) => p.nick)).toEqual([
      (await seatOf(me, rematch, 1))?.nick,
    ]);
    // The teen sees their own seat as theirs, without the alias.
    expect(await seatOf(teen, id, 1)).toMatchObject({ who: 'you', nick: null });
  });

  it('a block either way, a pending deletion and a deleted account leave the same nameless seat', async () => {
    const [me, other] = [await account('Оля'), await account('Марко')];
    const id = await played(me, other);
    const place = (await seatOf(me, id, 1))?.place;
    const nameless = { seat: 1, place, who: 'player', nick: null };
    for (const [blocker, blocked] of [
      [me, other],
      [other, me],
    ] as const) {
      await h.db.insert(blocks).values({ blocker, blocked });
      expect(await seatOf(me, id, 1)).toEqual(nameless);
      await h.db.delete(blocks).where(eq(blocks.blocker, blocker));
    }
    expect((await seatOf(me, id, 1))?.nick).toBe('Марко');
    await h.db.update(users).set({ deletionAt: new Date() }).where(eq(users.id, other));
    expect(await seatOf(me, id, 1)).toEqual(nameless);
    await h.db.transaction((tx) => deleteUsersIn(tx, [other]));
    expect(await seatOf(me, id, 1)).toEqual(nameless);
  });

  it('over HTTP: 200 for its player, the same 404 for a stranger, an unknown id and a bad id', async () => {
    const [me, other] = [await account('Оля'), await account('Марко')];
    const id = await played(me, other);
    const get = async (user: string | null, matchId: string) => {
      const req = Object.assign(Readable.from([]), {
        method: 'GET',
        url: `/api/profile/matches/${matchId}`,
        headers: { authorization: 'Bearer x' },
      });
      const answer = { status: 0, body: '' };
      const res = {
        headersSent: false,
        writeHead(s: number) {
          answer.status = s;
          return this;
        },
        end(chunk?: string) {
          answer.body = chunk ?? '';
        },
      };
      const auth = {
        api: {
          getSession: () => Promise.resolve(user === null ? null : { user: { id: user } }),
        },
      } as unknown as GameAuth;
      await handleShop(
        { auth, db: h.db, catalogue: catalogueOf(SHOP_ITEMS), shopEnabled: false, providers: [] },
        req as unknown as IncomingMessage,
        res as unknown as ServerResponse,
      );
      return answer;
    };
    const mine = await get(me, id);
    expect(mine.status).toBe(200);
    expect((JSON.parse(mine.body) as { match: { seats: unknown[] } }).match.seats).toHaveLength(4);
    expect((await get(null, id)).status).toBe(401);
    const stranger = await get(await account('Чужий'), id);
    expect(stranger.status).toBe(404);
    expect(await get(me, randomUUID())).toEqual(stranger);
    expect(await get(me, 'not-an-id')).toEqual(stranger);
  });
});
