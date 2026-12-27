/**
 * Network audit r3 M3: during a rollout the waiting room lives on the old slot while the new one answers the API.
 * «Запросити» a friend is answered by the old slot (relay), the friend's inbox shows the room's code from the
 * database, and accepting the invite gives that code.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { createMatch } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { blocks, friendships, users } from '../db/schema.ts';
import { FORWARDED_HEADER } from '../deploy/routing.ts';
import { handleFriends } from './http.ts';
import { peerWaitingCodes } from './room-invites.ts';

let h: DbHandle;
let oldSlot: Server;
let newSlot: Server;
let oldBase = '';
let newBase = '';
const relayed: string[] = [];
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
/** The waiting room of the old slot: id → code and members. */
const oldRooms = new Map<string, { code: string; members: Set<string>; seats?: string[] }>();

async function listen(s: Server): Promise<string> {
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
}

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  oldSlot = createServer((req, res) => {
    void handleFriends(
      {
        auth,
        db: h.db,
        limits: null,
        rooms: {
          byId: (id) => {
            const r = oldRooms.get(id);
            return r === undefined
              ? null
              : {
                  waitingRoom: { code: r.code },
                  holdsSeat: (u: string) => r.members.has(u),
                  userOfSlot: (slot: number) => r.seats?.[slot] ?? null,
                };
          },
        },
      },
      req,
      res,
    );
  });
  oldBase = await listen(oldSlot);
  newSlot = createServer((req, res) => {
    void handleFriends(
      {
        auth,
        db: h.db,
        limits: null,
        rooms: { byId: () => null },
        relay: async (room, rq, rs, body) => {
          if (!oldRooms.has(room.id)) return false;
          relayed.push(rq.url ?? '');
          const answer = await fetch(`${oldBase}${rq.url ?? ''}`, {
            method: rq.method ?? 'GET',
            headers: {
              [FORWARDED_HEADER]: '1',
              ...(rq.headers.authorization === undefined
                ? {}
                : { authorization: rq.headers.authorization }),
            },
            ...(body === null ? {} : { body }),
          });
          rs.writeHead(answer.status, { 'content-type': 'application/json' });
          rs.end(await answer.text());
          return true;
        },
        peerCodes: (userId, now) => peerWaitingCodes(h.db, userId, 'server-b', now),
      },
      req,
      res,
    );
  });
  newBase = await listen(newSlot);
});
afterAll(async () => {
  await new Promise((r) => oldSlot.close(r));
  await new Promise((r) => newSlot.close(r));
  await h.close();
});

async function user(): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: false,
  });
  return id;
}
const call = (token: string, method: string, path: string, body?: unknown) =>
  fetch(`${newBase}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

describe('friend invites into a waiting room on the other slot', () => {
  it('invite is relayed; inbox and accept give the code from the database', async () => {
    const host = await user();
    const friend = await user();
    const [lo, hi] = host < friend ? [host, friend] : [friend, host];
    await h.db.insert(friendships).values({ userLo: lo, userHi: hi, since: new Date() });
    const roomId = randomUUID();
    const code = `Q${randomUUID().slice(0, 5).toUpperCase()}`;
    await createMatch(h.db, {
      id: roomId,
      code,
      seats: 4,
      settings: { seats: 4, limitMin: 60 },
      ownerMachine: 'server-a',
      leaseUntil: new Date(Date.now() + 60_000),
      engineVersion: ENGINE_VERSION,
      serverBuild: 'dev',
      protocolVersion: PROTOCOL_VERSION,
    });
    oldRooms.set(roomId, { code, members: new Set([host]) });

    const sent = await call(host, 'POST', `/api/friends/${friend}/invite`, { roomId });
    expect(sent.status).toBe(200);
    expect(relayed).toEqual([`/api/friends/${friend}/invite`]);
    const { id } = (await sent.json()) as { id: string };

    const box = (await (await call(friend, 'GET', '/api/inbox')).json()) as {
      invites: { id: string; code: string }[];
    };
    expect(box.invites.map((i) => [i.id, i.code])).toEqual([[id, code]]);

    const taken = await call(friend, 'POST', `/api/inbox/invites/${id}/accept`);
    expect(taken.status).toBe(200);
    expect(await taken.json()).toEqual({ code });
  });

  it('a block by room seat is answered by the slot that holds the room', async () => {
    const me = await user();
    const other = await user();
    const roomId = randomUUID();
    oldRooms.set(roomId, { code: 'ZZZZZZ', members: new Set([me, other]), seats: [me, other] });
    const res = await call(me, 'POST', '/api/blocks', { roomId, slot: 1 });
    expect(res.status).toBe(200);
    expect(relayed).toContain('/api/blocks');
    const [row] = await h.db.select().from(blocks).where(eq(blocks.blocker, me));
    expect(row?.blocked).toBe(other);
  });

  it('a room no slot holds is still refused here', async () => {
    const host = await user();
    const res = await call(host, 'POST', `/api/friends/${await user()}/invite`, {
      roomId: randomUUID(),
    });
    expect(res.status).toBe(403);
  });
});
