/** #100 part 2a on Postgres: the friends and invites routes report their product events for the acting user. */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EventName } from '@rollisle/protocol';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { codeOf } from '../friends/friends.ts';
import { handleFriends } from '../friends/http.ts';
import { handleInvites, type InviteRoom } from '../invites/http.ts';
import { MemoryRateLimitStore } from '../rate-limit.ts';
import type { Analytics } from './analytics.ts';

const T0 = new Date('2027-03-04T12:00:00Z');

interface Tracked {
  readonly userId: string;
  readonly name: EventName;
  readonly props: unknown;
}
let tracked: Tracked[] = [];
const recorder: Analytics = {
  track: (userId, name, props) => {
    tracked.push({ userId, name, props });
    return Promise.resolve();
  },
  pid: () => '',
};

/** Bearer token = user id (the fake session). */
const auth = {
  api: {
    getSession: async ({ headers }: { headers: Headers }) => {
      const token = headers.get('authorization')?.replace(/^Bearer /, '');
      return token === undefined ? null : { user: { id: token } };
    },
  },
} as unknown as GameAuth;

const rooms = new Map<string, InviteRoom>();
let h: DbHandle;
let server: Server;
let base = '';

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  const limits = new MemoryRateLimitStore();
  server = createServer((req, res) => {
    const deps = { auth, db: h.db, limits, now: () => T0, analytics: recorder };
    if ((req.url ?? '').startsWith('/api/invites'))
      void handleInvites(
        { ...deps, rooms: { byId: (id) => rooms.get(id) ?? null, byCode: () => null } },
        req,
        res,
      );
    else void handleFriends(deps, req, res);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await h.close();
});
beforeEach(() => {
  tracked = [];
});

async function user(): Promise<string> {
  const id = randomUUID();
  await h.db
    .insert(users)
    .values({ id, name: 'p', email: `${id}@example.invalid`, nick: `p${id.slice(0, 4)}` });
  return id;
}

function post(me: string, path: string, body: unknown): Promise<Response> {
  return fetch(`${base}${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${me}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('server events (#100 part 2a)', () => {
  it('a request, then its accept: friend_request for the sender, friend_added for the one who accepts', async () => {
    const a = await user();
    const b = await user();
    const { code } = await codeOf(h.db, b);
    expect((await post(a, '/api/friends/requests', { source: 'link', code })).status).toBe(200);
    const list = (await (
      await fetch(`${base}/api/friends`, { headers: { authorization: `Bearer ${b}` } })
    ).json()) as { incoming: { id: string }[] };
    const id = list.incoming[0]?.id ?? '';
    expect((await post(b, `/api/friends/requests/${id}/accept`, {})).status).toBe(200);
    await vi.waitFor(() => expect(tracked).toHaveLength(2)); // the accept event is detached
    expect(tracked).toEqual([
      { userId: a, name: 'friend_request', props: { source: 'link' } },
      { userId: b, name: 'friend_added', props: { source: 'link' } },
    ]);
  });

  it('crossing requests: the second one is friend_added; refusals and declines report nothing', async () => {
    const a = await user();
    const b = await user();
    await post(a, '/api/friends/requests', { source: 'code', code: (await codeOf(h.db, b)).code });
    await post(b, '/api/friends/requests', { source: 'code', code: (await codeOf(h.db, a)).code });
    expect(
      (await post(a, '/api/friends/requests', { source: 'code', code: 'ZZZZZZ' })).status,
    ).toBe(409);
    const c = await user();
    await post(c, '/api/friends/requests', { source: 'code', code: (await codeOf(h.db, a)).code });
    const list = (await (
      await fetch(`${base}/api/friends`, { headers: { authorization: `Bearer ${a}` } })
    ).json()) as { incoming: { id: string }[] };
    await post(a, `/api/friends/requests/${list.incoming[0]?.id ?? ''}/decline`, {});
    expect(tracked).toEqual([
      { userId: a, name: 'friend_request', props: { source: 'code' } },
      { userId: b, name: 'friend_added', props: { source: 'code' } },
      { userId: c, name: 'friend_request', props: { source: 'code' } },
    ]);
  });

  it('block and report carry only the target kind', async () => {
    const a = await user();
    const b = await user();
    expect((await post(a, '/api/reports', { userId: b, kind: 'invite' })).status).toBe(200);
    expect((await post(a, '/api/blocks', { userId: b })).status).toBe(200);
    expect((await post(a, '/api/blocks', { userId: b })).status).toBe(200); // repeated: no event
    expect((await post(a, '/api/blocks', { userId: randomUUID() })).status).toBe(404);
    expect(tracked).toEqual([
      { userId: a, name: 'report', props: { target: 'invite' } },
      { userId: a, name: 'block', props: { target: 'nick' } },
    ]);
  });

  it('invite_created with the kind and the invite id; a refused invite reports nothing', async () => {
    const host = await user();
    const roomId = randomUUID();
    rooms.set(roomId, {
      waitingRoom: { code: 'K7MQ2X', hostUserId: host, taken: 1, seats: 4 },
      holdsSeat: (id) => id === host,
      notifyHostCannotJoin: () => undefined,
    });
    const ok = await post(host, '/api/invites', { kind: 'code', roomId });
    expect(ok.status).toBe(200);
    const { id } = (await ok.json()) as { id: string };
    expect((await post(await user(), '/api/invites', { kind: 'link', roomId })).status).toBe(403);
    expect(tracked).toEqual([
      { userId: host, name: 'invite_created', props: { kind: 'code', invite_id: id } },
    ]);
  });
});
