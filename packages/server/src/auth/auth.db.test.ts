/** Spec #69 §2, §7 on Postgres: guests are stored in `users`, stale ones without a match go after 7 days (D88). */
import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { PgMatchStore } from '../db/pg-store.ts';
import { sessions, users } from '../db/schema.ts';
import { createAuth, userOfToken, type GameAuth } from './auth.ts';
import { deleteStaleGuests, GUEST_TTL_MS } from './guest-cleanup.ts';

let h: DbHandle;
let auth: GameAuth;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: h.db,
    webOrigin: null,
    rateLimit: false,
  });
});
afterAll(async () => {
  await h.close();
});

async function guest(): Promise<{ id: string; token: string }> {
  const res = await auth.handler(
    new Request('http://localhost/api/auth/sign-in/anonymous', { method: 'POST' }),
  );
  expect(res.status).toBe(200);
  const body = (await res.json()) as { token: string; user: { id: string } };
  return { id: body.user.id, token: body.token };
}

describe('guest in the database', () => {
  it('a sign-in stores the guest with its nick, the anonymous flag and 0 finished matches', async () => {
    const g = await guest();
    const [row] = await h.db.select().from(users).where(eq(users.id, g.id));
    expect(row?.isAnonymous).toBe(true);
    expect(row?.nick).toMatch(/^[\p{L}]+ \d{4}$/u);
    expect(row?.name).toBe(row?.nick);
    expect(row?.finishedMatches).toBe(0);
    expect(await h.db.select().from(sessions).where(eq(sessions.userId, g.id))).toHaveLength(1);
    expect(await userOfToken(auth, g.token)).toEqual({
      id: g.id,
      nick: row?.nick,
      finishedMatches: 0,
    });
  });
});

describe('stale guest cleanup', () => {
  it('deletes guests older than 7 days without a seat, keeps guests with a seat and recent ones', async () => {
    const stale = await guest();
    const seated = await guest();
    const recent = await guest();
    const created = new Date('2026-01-01T00:00:00Z');
    await h.db
      .update(users)
      .set({ createdAt: created })
      .where(inArray(users.id, [stale.id, seated.id]));
    await h.db
      .update(users)
      .set({ createdAt: new Date(created.getTime() + GUEST_TTL_MS) })
      .where(eq(users.id, recent.id));

    const matchId = randomUUID();
    const store = new PgMatchStore(h.db, `m-${randomUUID()}`, 'test');
    await store.createWaiting({ id: matchId, code: null, seats: 2, settings: { seats: 2 } });
    await store.start(
      matchId,
      [
        { seat: 0, userId: seated.id, tokenHash: null, botLevel: null },
        { seat: 1, userId: null, tokenHash: null, botLevel: 'easy' },
      ],
      new Date(),
    );

    // Exactly 7 days after creation nothing is stale yet; one millisecond later the seatless old guest is.
    const ids = [stale.id, seated.id, recent.id];
    const left = async (): Promise<string[]> =>
      (await h.db.select({ id: users.id }).from(users).where(inArray(users.id, ids))).map(
        (r) => r.id,
      );
    await deleteStaleGuests(h.db, new Date(created.getTime() + GUEST_TTL_MS));
    expect((await left()).sort()).toEqual([...ids].sort());
    await deleteStaleGuests(h.db, new Date(created.getTime() + GUEST_TTL_MS + 1));
    expect((await left()).sort()).toEqual([seated.id, recent.id].sort());
    // Its sessions went with it.
    expect(await h.db.select().from(sessions).where(eq(sessions.userId, stale.id))).toHaveLength(0);
    expect(await userOfToken(auth, stale.token)).toBeNull();
  });
});
