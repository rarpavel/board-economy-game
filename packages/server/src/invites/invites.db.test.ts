/** #99 part 1 on Postgres: create (members of a waiting room only), previews, the age-gate refusal, retention, merge. */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { aliasLocale, minorAlias } from '../accounts/minor-alias.ts';
import { deleteUsersIn } from '../accounts/delete.ts';
import { mergeGuestInto } from '../accounts/merge.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { invites, users } from '../db/schema.ts';
import { LIMITS, MemoryRateLimitStore } from '../rate-limit.ts';
import { RULES } from '../retention/rules.ts';
import { BLOCKED_LIMIT, handleInvites, ROOM_INVITE_TTL_MS, type InviteRoom } from './http.ts';
import { createInvite, INVITE_ID, liveInvite } from './invites.ts';

const T0 = new Date('2027-03-01T12:00:00Z');
let now = T0;

let h: DbHandle;
let server: Server;
let base = '';
/** Bearer token = user id (the fake session). */
const auth = {
  api: {
    getSession: async ({ headers }: { headers: Headers }) => {
      const token = headers.get('authorization')?.replace(/^Bearer /, '');
      return token === undefined ? null : { user: { id: token } };
    },
  },
} as unknown as GameAuth;

class FakeRoom implements InviteRoom {
  waitingRoom: InviteRoom['waitingRoom'];
  readonly members: Set<string>;
  notices = 0;
  constructor(host: string, code: string, members: string[] = []) {
    this.members = new Set([host, ...members]);
    this.waitingRoom = { code, hostUserId: host, taken: this.members.size, seats: 4 };
  }
  holdsSeat(userId: string): boolean {
    return this.members.has(userId);
  }
  notifyHostCannotJoin(): void {
    this.notices++;
  }
}
const rooms = new Map<string, FakeRoom>();
let limits = new MemoryRateLimitStore();

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  server = createServer((req, res) => {
    void handleInvites(
      {
        auth,
        db: h.db,
        limits,
        now: () => now,
        rooms: {
          byId: (id) => rooms.get(id) ?? null,
          byCode: (code) => [...rooms.values()].find((r) => r.waitingRoom?.code === code) ?? null,
        },
      },
      req,
      res,
    );
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await h.close();
});

async function user(opts: { nick?: string; minorUntil?: Date; anonymous?: boolean } = {}) {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: opts.nick ?? `p${id.slice(0, 4)}`,
    minorUntil: opts.minorUntil ?? null,
    isAnonymous: opts.anonymous ?? false,
  });
  return id;
}

const create = (token: string | null, body: unknown) =>
  fetch(`${base}/api/invites`, {
    method: 'POST',
    headers: token === null ? {} : { authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

/** Not loopback, so the IP limits apply (the guard sets this header on real requests). */
const fromIp = { 'x-rollisle-client-ip': '203.0.113.9' };

describe('invites (#99 part 1)', () => {
  it('a member of a waiting room creates a link; others, unknown rooms and started rooms are refused', async () => {
    now = T0;
    const host = await user({ nick: 'Оля' });
    const guest = await user();
    const stranger = await user();
    const roomId = randomUUID();
    const room = new FakeRoom(host, 'K7MQ2X', [guest]);
    rooms.set(roomId, room);

    const ok = await create(guest, { kind: 'link', roomId });
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { id: string; code: string; path: string };
    expect(body.id).toMatch(INVITE_ID);
    expect(body).toEqual({ id: body.id, code: 'K7MQ2X', path: `/r/K7MQ2X?i=${body.id}` });
    const [row] = await h.db.select().from(invites).where(eq(invites.id, body.id));
    expect(row).toMatchObject({ kind: 'link', roomId, createdBy: guest, usedAt: null });
    expect(row?.expiresAt.getTime()).toBe(T0.getTime() + ROOM_INVITE_TTL_MS);

    expect((await create(null, { kind: 'link', roomId })).status).toBe(401);
    expect((await create(stranger, { kind: 'link', roomId })).status).toBe(403);
    expect((await create(host, { kind: 'link', roomId: randomUUID() })).status).toBe(403);
    expect((await create(host, { kind: 'call_friend', roomId })).status).toBe(400);
    expect((await create(host, { kind: 'link', roomId, text: 'x' })).status).toBe(400);
    room.waitingRoom = null;
    expect((await create(host, { kind: 'link', roomId })).status).toBe(409);
  });

  it('previews show nick, skin and seats only; a 13–17 host has an alias (D431); expired or unknown is 404', async () => {
    now = T0;
    const host = await user({ nick: 'Оля' });
    const roomId = randomUUID();
    rooms.set(roomId, new FakeRoom(host, 'AB3CD4'));
    const id = await createInvite(h.db, {
      kind: 'link',
      roomId,
      createdBy: host,
      expiresAt: new Date(T0.getTime() + 60_000),
    });
    const get = (path: string) => fetch(`${base}${path}`, { headers: fromIp });
    const p = await get(`/api/invites/${id}/preview`);
    expect(await p.json()).toEqual({ nick: 'Оля', skin: 'skin.ua', taken: 1, seats: 4 });
    expect(await (await get('/api/rooms/AB3CD4/preview')).json()).toEqual({
      nick: 'Оля',
      skin: 'skin.ua',
      taken: 1,
      seats: 4,
    });
    expect((await get('/api/invites/nope/preview')).status).toBe(404);

    const minor = await user({ nick: 'Тарас', minorUntil: new Date('2030-01-01') });
    const minorRoom = randomUUID();
    rooms.set(minorRoom, new FakeRoom(minor, 'MN4PQ6'));
    const byCode = ((await (await get('/api/rooms/MN4PQ6/preview')).json()) as { nick: unknown })
      .nick;
    expect(byCode).toMatch(/^\S.* \d{4}$/);
    expect(byCode).not.toContain('Тарас');

    const minorInvite = await createInvite(h.db, {
      kind: 'link',
      roomId: minorRoom,
      createdBy: minor,
      expiresAt: new Date(T0.getTime() + 60_000),
    });
    expect(
      ((await (await get(`/api/invites/${minorInvite}/preview`)).json()) as { nick: unknown }).nick,
    ).toBe(minorAlias(minor, minorRoom, aliasLocale('Тарас')).nick);

    // The room started: its invite no longer previews.
    const started = rooms.get(roomId);
    if (started === undefined) throw new Error('no room');
    started.waitingRoom = null;
    expect((await get(`/api/invites/${id}/preview`)).status).toBe(404);

    now = new Date(T0.getTime() + 61_000);
    expect((await get(`/api/invites/${id}/preview`)).status).toBe(404);
    expect(await liveInvite(h.db, id, now)).toBeNull();
  });

  it('unknown room codes count as code misses: one past the limit in 10 minutes is 429', async () => {
    now = T0;
    limits = new MemoryRateLimitStore();
    const headers = { 'x-rollisle-client-ip': '198.51.100.7' };
    // Scenario audit r1 H-4: the limit is LIMITS.codeMiss.max (was 10).
    for (let i = 0; i < LIMITS.codeMiss.max; i++)
      expect(
        (await fetch(`${base}/api/rooms/ZZ${String(i).padStart(4, 'Z')}/preview`, { headers }))
          .status,
      ).toBe(404);
    expect((await fetch(`${base}/api/rooms/ZZZZZZ/preview`, { headers })).status).toBe(429);
  });

  it('the age-gate refusal tells the host only, answers 204 whatever happened, and is rate limited', async () => {
    now = T0;
    limits = new MemoryRateLimitStore();
    const host = await user();
    const roomId = randomUUID();
    const room = new FakeRoom(host, 'RT6UW7');
    rooms.set(roomId, room);
    const id = await createInvite(h.db, {
      kind: 'link',
      roomId,
      createdBy: host,
      expiresAt: new Date(T0.getTime() + 60_000),
    });
    const blocked = (inviteId: string) =>
      fetch(`${base}/api/invites/${inviteId}/blocked`, { method: 'POST', headers: fromIp });
    expect((await blocked(id)).status).toBe(204);
    expect(room.notices).toBe(1);
    expect((await blocked('AAAAAAAAAA')).status).toBe(204);
    expect(room.notices).toBe(1);
    // At most 3 per invite in 10 minutes reach the host.
    await blocked(id);
    await blocked(id);
    await blocked(id);
    expect(room.notices).toBe(3);
    for (let i = 2; i < BLOCKED_LIMIT.max; i++) await blocked(id);
    expect((await blocked(id)).status).toBe(429);
  });

  it('retention drops an invite a day after expiry; delete and merge steps', async () => {
    now = T0;
    const a = await user();
    const old = await createInvite(h.db, {
      kind: 'code',
      roomId: 'r',
      createdBy: a,
      expiresAt: new Date(T0.getTime() - 2 * 86_400_000),
    });
    const fresh = await createInvite(h.db, {
      kind: 'code',
      roomId: 'r',
      createdBy: a,
      expiresAt: new Date(T0.getTime() + 60_000),
    });
    const used = await createInvite(h.db, {
      kind: 'code',
      roomId: 'r',
      createdBy: a,
      expiresAt: new Date(T0.getTime() + 60_000),
    });
    await h.db
      .update(invites)
      .set({ usedAt: new Date(T0.getTime() - 2 * 86_400_000) })
      .where(eq(invites.id, used));
    // Expired less than a day ago: kept.
    const recent = await createInvite(h.db, {
      kind: 'code',
      roomId: 'r',
      createdBy: a,
      expiresAt: new Date(T0.getTime() - 86_400_000 + 60_000),
    });
    const rule = RULES.find((r) => r.name === 'oldInvites');
    if (rule === undefined) throw new Error('no rule');
    expect(await rule.count(h.db, T0)).toBeGreaterThanOrEqual(1);
    await rule.deleteBatch(h.db, T0, 1000);
    const left = await h.db
      .select({ id: invites.id })
      .from(invites)
      .where(eq(invites.createdBy, a));
    expect(left.map((r) => r.id).sort()).toEqual([fresh, recent].sort());
    expect(left.map((r) => r.id)).not.toContain(old);
    expect(left.map((r) => r.id)).not.toContain(used);

    const guest = await user({ anonymous: true });
    const account = await user();
    const g = await createInvite(h.db, {
      kind: 'link',
      roomId: 'r',
      createdBy: guest,
      expiresAt: new Date(T0.getTime() + 60_000),
    });
    expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
    const [moved] = await h.db.select().from(invites).where(eq(invites.id, g));
    expect(moved?.createdBy).toBe(account);

    await h.db.transaction((tx) => deleteUsersIn(tx, [account]));
    expect(await h.db.select().from(invites).where(eq(invites.id, g))).toEqual([]);
  });
});
