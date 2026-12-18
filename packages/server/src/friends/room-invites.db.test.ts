/**
 * #110 decision 7 on Postgres: «Запросити» a friend to the inviter's waiting room, the hub inbox (requests and
 * invites, 10 min, rooms that still wait), accept/dismiss, refusals (not friends, block, friend in a match, not a
 * member of a waiting room), the #120 push of a new invite, and the merge/delete registries.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { friendships, invites, matchSeats, matches, users } from '../db/schema.ts';
import { deleteUsersIn } from '../accounts/delete.ts';
import { mergeGuestInto } from '../accounts/merge.ts';
import type { PushPayload } from '../push/push.ts';
import { block } from './friends.ts';
import { handleFriends } from './http.ts';
import { FRIEND_INVITE_TTL_MS } from './room-invites.ts';

const T0 = new Date('2027-03-02T12:00:00Z');
let now = T0;
let h: DbHandle;
let server: Server;
let base = '';
const auth = {
  api: {
    getSession: async ({ headers }: { headers: Headers }) => {
      const token = headers.get('authorization')?.replace(/^Bearer /, '');
      if (token === undefined) return null;
      const [u] = await h.db.select().from(users).where(eq(users.id, token));
      return u === undefined ? null : { user: u };
    },
  },
} as unknown as GameAuth;

/** Waiting rooms of the fake server: room id → code and members. */
const rooms = new Map<string, { code: string | null; members: Set<string> }>();
const pushes: { userId: string; payload: PushPayload }[] = [];

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  server = createServer((req, res) => {
    void handleFriends(
      {
        auth,
        db: h.db,
        limits: null,
        now: () => now,
        rooms: {
          byId: (id) => {
            const r = rooms.get(id);
            return r === undefined
              ? null
              : {
                  waitingRoom: r.code === null ? null : { code: r.code },
                  holdsSeat: (u: string) => r.members.has(u),
                };
          },
        },
        push: (userId, payload) => pushes.push({ userId, payload }),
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

async function user(opts: { nick?: string; anonymous?: boolean; minorUntil?: Date } = {}) {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: opts.nick ?? `p${id.slice(0, 4)}`,
    isAnonymous: opts.anonymous ?? false,
    minorUntil: opts.minorUntil ?? null,
  });
  return id;
}
async function friends(a: string, b: string): Promise<void> {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  await h.db.insert(friendships).values({ userLo: lo, userHi: hi, since: T0 });
}
function waitingRoom(host: string, code = 'K7M2QX'): string {
  const id = randomUUID();
  rooms.set(id, { code, members: new Set([host]) });
  return id;
}
const call = (token: string, method: string, path: string, body?: unknown) =>
  fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const invite = (from: string, to: string, roomId: string) =>
  call(from, 'POST', `/api/friends/${to}/invite`, { roomId });
type Inbox = {
  requests: unknown[];
  invites: { id: string; fromUserId: string; nick: string; code: string; expiresAt: string }[];
};
const inbox = async (token: string): Promise<Inbox> =>
  (await (await call(token, 'GET', '/api/inbox')).json()) as Inbox;

describe('room invites to friends (#110 decision 7)', () => {
  it('a friend gets the invite in the inbox and a push; accept gives the code; it lasts 10 minutes', async () => {
    now = T0;
    const host = await user({ nick: 'Оля' });
    const friend = await user();
    await friends(host, friend);
    const room = waitingRoom(host);
    const res = await invite(host, friend, room);
    expect(res.status).toBe(200);
    const { id } = (await res.json()) as { id: string };
    // The same invite again: no second row, no second push.
    expect(await (await invite(host, friend, room)).json()).toEqual({ id });
    expect(pushes.filter((p) => p.userId === friend)).toEqual([
      { userId: friend, payload: { kind: 'friendInvite', nick: 'Оля', url: '/r/K7M2QX' } },
    ]);
    const box = await inbox(friend);
    expect(box.invites).toEqual([
      {
        id,
        fromUserId: host,
        nick: 'Оля',
        tag: null,
        code: 'K7M2QX',
        expiresAt: new Date(T0.getTime() + FRIEND_INVITE_TTL_MS).toISOString(),
      },
    ]);
    expect(box.requests).toEqual([]);
    // Not for anyone else.
    expect((await call(host, 'POST', `/api/inbox/invites/${id}/accept`)).status).toBe(404);
    const accepted = await call(friend, 'POST', `/api/inbox/invites/${id}/accept`);
    expect(await accepted.json()).toEqual({ code: 'K7M2QX' });
    expect((await inbox(friend)).invites).toEqual([]);
    expect((await call(friend, 'POST', `/api/inbox/invites/${id}/accept`)).status).toBe(404);

    // A new invite expires after 10 minutes; one to a room that started is not shown.
    const second = (await (await invite(host, friend, room)).json()) as { id: string };
    now = new Date(T0.getTime() + FRIEND_INVITE_TTL_MS + 1);
    expect((await inbox(friend)).invites).toEqual([]);
    expect((await call(friend, 'POST', `/api/inbox/invites/${second.id}/dismiss`)).status).toBe(
      404,
    );
    now = T0;
    const started = waitingRoom(host, 'ZZZZZZ');
    await invite(host, friend, started);
    rooms.set(started, { code: null, members: new Set([host]) });
    expect((await inbox(friend)).invites.map((i) => i.code)).toEqual(['K7M2QX']);
  });

  it('dismiss («Не зараз») uses the invite up; a 13–17 inviter’s nick stays off the push', async () => {
    now = T0;
    const host = await user({ minorUntil: new Date('2031-01-01') });
    const friend = await user();
    await friends(host, friend);
    const { id } = (await (await invite(host, friend, waitingRoom(host))).json()) as { id: string };
    expect(pushes.find((p) => p.userId === friend)?.payload.nick).toBeNull();
    expect((await call(friend, 'POST', `/api/inbox/invites/${id}/dismiss`)).status).toBe(200);
    expect((await inbox(friend)).invites).toEqual([]);
  });

  it('refused: not friends, a block, a friend in a match, not a member, a room that no longer waits', async () => {
    now = T0;
    const host = await user();
    const stranger = await user();
    const friend = await user();
    const playing = await user();
    await friends(host, friend);
    await friends(host, playing);
    const room = waitingRoom(host);
    const refused = async (to: string, roomId = room) => (await invite(host, to, roomId)).json();
    expect(await refused(stranger)).toEqual({ refused: 'notFriends' });
    const matchId = randomUUID();
    await h.db.insert(matches).values({
      id: matchId,
      status: 'playing',
      ownerMachine: 'm',
      leaseUntil: T0,
      engineVersion: 'x',
      serverBuild: 'dev',
      protocolVersion: 8,
      seats: 2,
      settings: {},
      startedAt: T0,
    });
    await h.db.insert(matchSeats).values({ matchId, seat: 0, userId: playing });
    expect(await refused(playing)).toEqual({ refused: 'inMatch' });
    // A friend who hides their status is not refused: the answer must not tell that they play.
    await h.db.update(users).set({ showOnline: false }).where(eq(users.id, playing));
    expect((await invite(host, playing, room)).status).toBe(200);
    expect((await invite(stranger, friend, room)).status).toBe(403);
    expect((await invite(host, friend, randomUUID())).status).toBe(403);
    rooms.set(room, { code: null, members: new Set([host]) });
    expect(await refused(friend)).toEqual({ refused: 'notWaiting' });

    // A block after the invite takes it out of the inbox and refuses new ones.
    const room2 = waitingRoom(host);
    expect((await invite(host, friend, room2)).status).toBe(200);
    await block(h.db, friend, host, now);
    expect((await inbox(friend)).invites).toEqual([]);
    expect(await refused(friend, room2)).toEqual({ refused: 'notFriends' });
  });

  it('removing the friend takes the invite out of the inbox', async () => {
    now = T0;
    const host = await user();
    const friend = await user();
    await friends(host, friend);
    expect((await invite(host, friend, waitingRoom(host))).status).toBe(200);
    expect((await call(host, 'DELETE', `/api/friends/${friend}`)).status).toBe(200);
    expect((await inbox(friend)).invites).toEqual([]);
  });

  it('merge moves invites to the guest into the account; deletion removes them', async () => {
    now = T0;
    const host = await user();
    const guest = await user({ anonymous: true });
    const account = await user();
    await friends(host, guest);
    const { id } = (await (await invite(host, guest, waitingRoom(host))).json()) as { id: string };
    expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
    expect((await inbox(account)).invites.map((i) => i.id)).toEqual([id]);
    await h.db.transaction((tx) => deleteUsersIn(tx, [account]));
    expect(await h.db.select().from(invites).where(eq(invites.id, id))).toEqual([]);
  });
});
