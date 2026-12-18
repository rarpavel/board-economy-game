/**
 * #99 «Реванш разом» (D19) API on Postgres: creating a `rematch` invite (a person of the match while the room allows
 * it), its preview and «open» answer, accepting it and polling for the rematch room, with a fake room.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { invites, users } from '../db/schema.ts';
import { MemoryRateLimitStore } from '../rate-limit.ts';
import { handleInvites, REMATCH_INVITE_TTL_MS, type InviteRoom } from './http.ts';

const T0 = new Date('2027-03-02T12:00:00Z');

let h: DbHandle;
let server: Server;
let base = '';
/** Bearer token = user id (the fake session); every fake user has finished 4 matches. */
const auth = {
  api: {
    getSession: async ({ headers }: { headers: Headers }) => {
      const token = headers.get('authorization')?.replace(/^Bearer /, '');
      return token === undefined
        ? null
        : { user: { id: token, finishedMatches: 4, botLevel: 'medium' } };
    },
  },
} as unknown as GameAuth;

type Guest = { userId: string; finishedMatches: number | null; botLevel: string | null };

/** A match whose rematch takes `free` guests; `went` = the rematch room once the vote started it. */
class ResultsRoom implements InviteRoom {
  readonly waitingRoom = null;
  readonly people: Set<string>;
  readonly guests: Guest[] = [];
  open = true;
  went: string | null = null;
  failing = false;
  private readonly free: number;
  readonly refuse: Set<string>;
  constructor(people: Set<string>, free: number, refuse: Set<string> = new Set()) {
    this.people = people;
    this.free = free;
    this.refuse = refuse;
  }
  /** The match is over: nobody holds a seat, people of the match still invite. */
  holdsSeat(): boolean {
    return false;
  }
  isMatchPerson(userId: string): boolean {
    return this.people.has(userId);
  }
  notifyHostCannotJoin(): void {}
  canInviteToRematch(): boolean {
    return this.open && this.guests.length < this.free;
  }
  get table() {
    return { taken: this.people.size + this.guests.length, seats: this.people.size + this.free };
  }
  async acceptRematchGuest(g: Guest): Promise<boolean> {
    if (this.failing) throw new Error('db down');
    if (this.guests.some((x) => x.userId === g.userId)) return true;
    if (!this.canInviteToRematch() || this.refuse.has(g.userId)) return false;
    this.guests.push(g);
    return true;
  }
  rematchGuestStatus(userId: string) {
    if (!this.guests.some((g) => g.userId === userId)) return 'gone' as const;
    return this.went === null ? ('waiting' as const) : { roomId: this.went };
  }
}
const rooms = new Map<string, InviteRoom>();
/** Rematch rooms of results rooms that closed: matchId → userId → roomId. */
const wentAfterClose = new Map<string, Map<string, string>>();

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  server = createServer((req, res) => {
    void handleInvites(
      {
        auth,
        db: h.db,
        limits: new MemoryRateLimitStore(),
        now: () => T0,
        rooms: {
          byId: (id) => rooms.get(id) ?? null,
          byCode: () => null,
          rematchGuestRoom: (matchId, userId) => wentAfterClose.get(matchId)?.get(userId) ?? null,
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

async function user(nick = 'Оля', minorUntil: Date | null = null): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick,
    minorUntil,
    isAnonymous: false,
  });
  return id;
}

const fromIp = { 'x-rollisle-client-ip': '203.0.113.31' };
const bearer = (token: string | null) =>
  token === null ? fromIp : { ...fromIp, authorization: `Bearer ${token}` };
const create = (token: string, body: unknown) =>
  fetch(`${base}/api/invites`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
const accept = (token: string | null, id: string) =>
  fetch(`${base}/api/invites/${id}/rematch`, { method: 'POST', headers: bearer(token) });
const poll = (token: string, id: string) =>
  fetch(`${base}/api/invites/${id}/rematch`, { headers: bearer(token) });

async function newInvite(host: string, matchId: string): Promise<string> {
  const res = await create(host, { kind: 'rematch', roomId: matchId });
  expect(res.status).toBe(200);
  const body = (await res.json()) as { id: string; path: string };
  expect(body).toEqual({ id: body.id, path: `/c/${body.id}` });
  return body.id;
}

describe('«Реванш разом» API (#99, D19)', () => {
  it('a person of the match creates a reusable link; others and a closed room are refused', async () => {
    const host = await user('Оля');
    const stranger = await user();
    const matchId = randomUUID();
    const room = new ResultsRoom(new Set([host]), 2);
    rooms.set(matchId, room);

    const id = await newInvite(host, matchId);
    const [row] = await h.db.select().from(invites).where(eq(invites.id, id));
    expect(row).toMatchObject({ kind: 'rematch', roomId: matchId, matchId, createdBy: host });
    expect(row?.expiresAt.getTime()).toBe(T0.getTime() + REMATCH_INVITE_TTL_MS);

    expect((await create(stranger, { kind: 'rematch', roomId: matchId })).status).toBe(403);
    room.open = false;
    const closed = await create(host, { kind: 'rematch', roomId: matchId });
    expect(closed.status).toBe(409);
    expect(await closed.json()).toEqual({ error: 'notInvitable' });
  });

  it('preview and open while seats are left; accept, poll waiting, then ready with the room', async () => {
    const host = await user('Оля');
    const f1 = await user('Марко');
    const f2 = await user('Ігор');
    const f3 = await user('Ліна');
    const matchId = randomUUID();
    const room = new ResultsRoom(new Set([host]), 2);
    rooms.set(matchId, room);
    const id = await newInvite(host, matchId);

    const preview = await fetch(`${base}/api/invites/${id}/preview`, { headers: fromIp });
    expect(await preview.json()).toEqual({ nick: 'Оля', skin: 'skin.ua', taken: 1, seats: 3 });
    const opened = await fetch(`${base}/api/invites/${id}`, { headers: bearer(f1) });
    expect(await opened.json()).toEqual({ kind: 'rematch', matchId });

    expect((await accept(null, id)).status).toBe(401);
    const a1 = await accept(f1, id);
    expect(a1.status).toBe(200);
    expect(await a1.json()).toEqual({ status: 'waiting' });
    expect(room.guests).toEqual([{ userId: f1, finishedMatches: 4, botLevel: 'medium' }]);
    // The same link again for a second friend; accepting twice changes nothing.
    expect(await (await accept(f2, id)).json()).toEqual({ status: 'waiting' });
    expect(await (await accept(f1, id)).json()).toEqual({ status: 'waiting' });
    expect(room.guests).toHaveLength(2);
    // Seats are gone: a third friend is refused, the preview and open answer 404.
    const full = await accept(f3, id);
    expect(full.status).toBe(403);
    expect(await full.json()).toEqual({ error: 'unavailable' });
    expect((await fetch(`${base}/api/invites/${id}/preview`, { headers: fromIp })).status).toBe(
      404,
    );
    expect((await fetch(`${base}/api/invites/${id}`, { headers: bearer(f3) })).status).toBe(404);
    // An accepted friend who reloads still learns where the link leads.
    expect(
      await (await fetch(`${base}/api/invites/${id}`, { headers: bearer(f1) })).json(),
    ).toEqual({ kind: 'rematch', matchId });

    expect(await (await poll(f3, id)).json()).toEqual({ status: 'gone' });
    room.went = randomUUID();
    expect(await (await poll(f1, id)).json()).toEqual({ status: 'ready', roomId: room.went });

    // The results room closed: the rematch room is still found for its guests.
    rooms.delete(matchId);
    wentAfterClose.set(matchId, new Map([[f2, room.went]]));
    expect(await (await poll(f2, id)).json()).toEqual({ status: 'ready', roomId: room.went });
    expect(await (await poll(f1, id)).json()).toEqual({ status: 'gone' });
    expect((await accept(f3, id)).status).toBe(403);
    expect(await (await accept(f2, id)).json()).toEqual({ status: 'ready', roomId: room.went });
  });

  it('a refused friend gets 403 with no reason; a storage error 503; other kinds are not rematch invites', async () => {
    const host = await user('Оля');
    const friend = await user();
    const matchId = randomUUID();
    const room = new ResultsRoom(new Set([host]), 1, new Set([friend]));
    rooms.set(matchId, room);
    const id = await newInvite(host, matchId);
    const refused = await accept(friend, id);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: 'unavailable' });
    room.failing = true;
    expect((await accept(await user(), id)).status).toBe(503);

    // Other kinds still need a seat held now: none on the results screen.
    const roomInvite = await create(host, { kind: 'link', roomId: matchId });
    expect(roomInvite.status).toBe(403);
    expect((await poll(friend, 'Nobody0000')).status).toBe(404);
  });
});
