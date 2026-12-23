/**
 * Network audit r2 N9: during a rollout the old server slot keeps its matches while the new one answers the API.
 * «Покликати друга» and an invite link of a match on the old slot are answered there, through the new slot.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { relayHttp } from '../deploy/forward.ts';
import { MemoryRateLimitStore } from '../rate-limit.ts';
import { handleInvites, type InviteRoom } from './http.ts';

let h: DbHandle;
let oldSlot: Server;
let newSlot: Server;
let base = '';
let oldPort = 0;
const relayed: string[] = [];
const auth = {
  api: {
    getSession: async ({ headers }: { headers: Headers }) => {
      const token = headers.get('authorization')?.replace(/^Bearer /, '');
      return token === undefined ? null : { user: { id: token } };
    },
  },
} as unknown as GameAuth;

class RunningRoom implements InviteRoom {
  readonly waitingRoom = null;
  readonly host: string;
  constructor(host: string) {
    this.host = host;
  }
  holdsSeat(userId: string): boolean {
    return userId === this.host;
  }
  notifyHostCannotJoin(): void {}
  canCallFriend(seat: number): boolean {
    return seat === 1;
  }
  get callFriendTable() {
    return { taken: 1, seats: 2 };
  }
}
/** The rooms of the draining slot; the new slot has none. */
const oldRooms = new Map<string, InviteRoom>();

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  const limits = new MemoryRateLimitStore();
  oldSlot = createServer((req, res) => {
    void handleInvites(
      {
        auth,
        db: h.db,
        limits,
        rooms: { byId: (id) => oldRooms.get(id) ?? null, byCode: () => null },
      },
      req,
      res,
    );
  });
  await new Promise<void>((r) => oldSlot.listen(0, '127.0.0.1', r));
  oldPort = (oldSlot.address() as AddressInfo).port;
  // The peer is a Docker service name on the VPS; here it is this host.
  const toLocal: typeof fetch = (url, init) => {
    relayed.push(String(url));
    return fetch(String(url).replace('http://server-a:', 'http://127.0.0.1:'), init);
  };
  const relay = relayHttp(oldPort, toLocal);
  newSlot = createServer((req, res) => {
    void handleInvites(
      {
        auth,
        db: h.db,
        limits,
        rooms: { byId: () => null, byCode: () => null },
        relay: (roomId, rq, rs, body) =>
          oldRooms.has(roomId) ? relay('server-a', rq, rs, body) : Promise.resolve(false),
      },
      req,
      res,
    );
  });
  await new Promise<void>((r) => newSlot.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(newSlot.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => oldSlot.close(r));
  await new Promise((r) => newSlot.close(r));
  await h.close();
});

async function user(nick: string): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick,
    isAnonymous: false,
  });
  return id;
}

const fromIp = { 'x-rollisle-client-ip': '203.0.113.40' };

describe('invites of a match on the draining slot (network audit r2 N9)', () => {
  it('«Покликати друга», its preview and its link are answered by the slot that holds the match', async () => {
    const host = await user('Оля');
    const friend = await user('Марко');
    const matchId = randomUUID();
    oldRooms.set(matchId, new RunningRoom(host));

    const made = await fetch(`${base}/api/invites`, {
      method: 'POST',
      headers: { ...fromIp, authorization: `Bearer ${host}`, 'content-type': 'application/json' },
      body: JSON.stringify({ kind: 'call_friend', roomId: matchId, seat: 1 }),
    });
    expect(made.status).toBe(200);
    const { id, path } = (await made.json()) as { id: string; path: string };
    expect(path).toBe(`/c/${id}`);

    const preview = await fetch(`${base}/api/invites/${id}/preview`, { headers: fromIp });
    expect(await preview.json()).toEqual({ nick: 'Оля', skin: 'skin.ua', taken: 1, seats: 2 });
    const opened = await fetch(`${base}/api/invites/${id}`, {
      headers: { ...fromIp, authorization: `Bearer ${friend}` },
    });
    expect(await opened.json()).toEqual({ kind: 'call_friend', matchId });
    expect(relayed).toHaveLength(3);
  });

  it('a room on no slot answers as before', async () => {
    const host = await user('Оля');
    const res = await fetch(`${base}/api/invites`, {
      method: 'POST',
      headers: { ...fromIp, authorization: `Bearer ${host}` },
      body: JSON.stringify({ kind: 'call_friend', roomId: randomUUID(), seat: 1 }),
    });
    expect(res.status).toBe(403);
  });
});
