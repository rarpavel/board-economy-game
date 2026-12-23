/**
 * #99 part 2 «Покликати друга» on Postgres: creating a `call_friend` invite (a person of the running match, a bot
 * seat while the match clock is under half of the limit, spec З35), its preview and «open» answer, the single-use claim, and the friend seat in
 * `match_seats` / `matches.call_friend` that a restore and the meta step read.
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameAuth } from '../auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { createMatch, loadForRecovery, startMatch, takeBotSeat } from '../db/matches-repo.ts';
import { migrateDb } from '../db/migrate.ts';
import { invites, matchSeats, matches, users } from '../db/schema.ts';
import { hashToken, Lobby } from '../lobby.ts';
import { MemoryRateLimitStore } from '../rate-limit.ts';
import { CALL_FRIEND_TTL_MS, handleInvites, type InviteRoom } from './http.ts';
import { claimCallFriend, createInvite, INVITE_ID } from './invites.ts';
import { aliasLocale, minorAlias } from '../accounts/minor-alias.ts';

const T0 = new Date('2027-03-02T12:00:00Z');
let now = T0;
const MACHINE = 'call-friend-test';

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

/** A running match: `people` hold seats, `callable` are the bot seats a friend may take now. */
class RunningRoom implements InviteRoom {
  readonly waitingRoom = null;
  readonly people: Set<string>;
  readonly seats: number;
  callable: Set<number>;
  constructor(people: Set<string>, callable: number[], seats = 3) {
    this.people = people;
    this.seats = seats;
    this.callable = new Set(callable);
  }
  holdsSeat(userId: string): boolean {
    return this.people.has(userId);
  }
  notifyHostCannotJoin(): void {}
  canCallFriend(seat: number): boolean {
    return this.callable.has(seat);
  }
  get callFriendTable() {
    return this.callable.size === 0 ? null : { taken: this.people.size, seats: this.seats };
  }
}
const rooms = new Map<string, InviteRoom>();

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  server = createServer((req, res) => {
    void handleInvites(
      {
        auth,
        db: h.db,
        limits: new MemoryRateLimitStore(),
        now: () => now,
        rooms: { byId: (id) => rooms.get(id) ?? null, byCode: () => null },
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

const fromIp = { 'x-rollisle-client-ip': '203.0.113.21' };
const create = (token: string | null, body: unknown) =>
  fetch(`${base}/api/invites`, {
    method: 'POST',
    headers: token === null ? {} : { authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
const openInvite = (token: string | null, id: string) =>
  fetch(`${base}/api/invites/${id}`, {
    headers: token === null ? fromIp : { ...fromIp, authorization: `Bearer ${token}` },
  });

describe('«Покликати друга» API (#99 decision 4)', () => {
  it('a person of the match creates the link to a callable bot seat; others and other seats are refused', async () => {
    now = T0;
    const host = await user('Оля');
    const stranger = await user();
    const matchId = randomUUID();
    rooms.set(matchId, new RunningRoom(new Set([host]), [1]));

    const ok = await create(host, { kind: 'call_friend', roomId: matchId, seat: 1 });
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { id: string; path: string };
    expect(body.id).toMatch(INVITE_ID);
    expect(body).toEqual({ id: body.id, path: `/c/${body.id}` });
    const [row] = await h.db.select().from(invites).where(eq(invites.id, body.id));
    expect(row).toMatchObject({
      kind: 'call_friend',
      roomId: matchId,
      matchId,
      seat: 1,
      createdBy: host,
      usedAt: null,
    });
    expect(row?.expiresAt.getTime()).toBe(T0.getTime() + CALL_FRIEND_TTL_MS);

    expect((await create(stranger, { kind: 'call_friend', roomId: matchId, seat: 1 })).status).toBe(
      403,
    );
    const notCallable = await create(host, { kind: 'call_friend', roomId: matchId, seat: 2 });
    expect(notCallable.status).toBe(409);
    expect(await notCallable.json()).toEqual({ error: 'notCallable' });
    expect((await create(host, { kind: 'call_friend', roomId: matchId, seat: 9 })).status).toBe(
      400,
    );
  });

  it('preview: the inviting person’s nick (an alias for 13–17, D431) and the table; open: the match id, with a session', async () => {
    now = T0;
    const host = await user('Оля');
    const friend = await user('Марко');
    const matchId = randomUUID();
    const room = new RunningRoom(new Set([host]), [2]);
    rooms.set(matchId, room);
    const id = await createInvite(h.db, {
      kind: 'call_friend',
      roomId: matchId,
      matchId,
      seat: 2,
      createdBy: host,
      expiresAt: new Date(T0.getTime() + 60_000),
    });
    const preview = await fetch(`${base}/api/invites/${id}/preview`, { headers: fromIp });
    expect(await preview.json()).toEqual({ nick: 'Оля', skin: 'skin.ua', taken: 1, seats: 3 });

    expect((await openInvite(null, id)).status).toBe(401);
    const opened = await openInvite(friend, id);
    expect(await opened.json()).toEqual({ kind: 'call_friend', matchId });
    expect((await openInvite(friend, 'Nobody0000')).status).toBe(404);
    // An invite to a seat that is not free for a friend (taken, bankrupt) neither previews nor opens.
    const otherSeat = await createInvite(h.db, {
      kind: 'call_friend',
      roomId: matchId,
      matchId,
      seat: 1,
      createdBy: host,
      expiresAt: new Date(T0.getTime() + 60_000),
    });
    expect(
      (await fetch(`${base}/api/invites/${otherSeat}/preview`, { headers: fromIp })).status,
    ).toBe(404);
    expect((await openInvite(friend, otherSeat)).status).toBe(404);

    const minor = await user('Тарас', new Date('2031-01-01'));
    const minorInvite = await createInvite(h.db, {
      kind: 'call_friend',
      roomId: matchId,
      matchId,
      seat: 2,
      createdBy: minor,
      expiresAt: new Date(T0.getTime() + 60_000),
    });
    const p2 = await fetch(`${base}/api/invites/${minorInvite}/preview`, { headers: fromIp });
    expect(((await p2.json()) as { nick: unknown }).nick).toBe(
      minorAlias(minor, matchId, aliasLocale('Тарас')).nick,
    );

    // Round 3 is over: no preview, no open.
    room.callable.clear();
    expect((await fetch(`${base}/api/invites/${id}/preview`, { headers: fromIp })).status).toBe(
      404,
    );
    expect((await openInvite(friend, id)).status).toBe(404);
  });

  it('the claim is single use, for its own match only, and not after expiry', async () => {
    now = T0;
    const host = await user();
    const matchId = randomUUID();
    const make = (expiresAt: Date) =>
      createInvite(h.db, {
        kind: 'call_friend',
        roomId: matchId,
        matchId,
        seat: 1,
        createdBy: host,
        expiresAt,
      });
    const id = await make(new Date(T0.getTime() + 60_000));
    expect(await claimCallFriend(h.db, id, randomUUID(), T0)).toBeNull();
    const both = await Promise.all([
      claimCallFriend(h.db, id, matchId, T0),
      claimCallFriend(h.db, id, matchId, T0),
    ]);
    expect(both.sort()).toEqual([1, null]);
    const late = await make(new Date(T0.getTime() + 1000));
    expect(await claimCallFriend(h.db, late, matchId, new Date(T0.getTime() + 1000))).toBeNull();
    // A room link is not a call_friend invite.
    const link = await createInvite(h.db, {
      kind: 'link',
      roomId: matchId,
      createdBy: host,
      expiresAt: new Date(T0.getTime() + 60_000),
    });
    expect(await claimCallFriend(h.db, link, matchId, T0)).toBeNull();
  });
});

describe('the friend seat in storage (#99: match_seats, matches.call_friend)', () => {
  it('takeBotSeat stores user, token hash and joined_seq; the restore sees a human seat', async () => {
    const host = await user();
    const friend = await user();
    const id = randomUUID();
    await createMatch(h.db, {
      id,
      code: null,
      seats: 3,
      settings: { protocolVersion: PROTOCOL_VERSION, seats: 3 },
      ownerMachine: MACHINE,
      leaseUntil: new Date(Date.now() + 60_000),
      engineVersion: ENGINE_VERSION,
      serverBuild: 'test',
      protocolVersion: PROTOCOL_VERSION,
    });
    await startMatch(
      h.db,
      id,
      [
        { seat: 0, userId: null, tokenHash: null, botLevel: 'easy' },
        { seat: 1, userId: host, tokenHash: hashToken('host'), botLevel: null },
        { seat: 2, userId: null, tokenHash: null, botLevel: 'easy' },
      ],
      new Date(),
    );
    const seat = { seat: 2, userId: friend, tokenHash: hashToken('friend'), joinedSeq: 17 };
    expect(await takeBotSeat(h.db, id, 'another-machine', seat)).toBe(false);
    expect(await takeBotSeat(h.db, id, MACHINE, seat)).toBe(true);
    expect(await takeBotSeat(h.db, id, MACHINE, seat)).toBe(true);

    const [m] = await h.db.select().from(matches).where(eq(matches.id, id));
    expect(m?.callFriend).toBe(true);
    const [row] = await h.db
      .select()
      .from(matchSeats)
      .where(and(eq(matchSeats.matchId, id), eq(matchSeats.seat, 2)));
    expect(row).toMatchObject({
      userId: friend,
      tokenHash: hashToken('friend'),
      botLevel: null,
      joinedSeq: 17,
    });

    const rec = await loadForRecovery(h.db, id);
    if (rec === null) throw new Error('not recoverable');
    const tokens = new Map<number, string>();
    const owners = new Map<number, string>();
    for (const s of rec.seats) {
      if (s.tokenHash !== null) tokens.set(s.seat, s.tokenHash);
      if (s.userId !== null) owners.set(s.seat, s.userId);
    }
    const lobby = Lobby.restored(3, ['bot-0', 'human-0', 'bot-1'], tokens, owners);
    expect(lobby.startedTable?.participants.map((p) => p.kind)).toEqual(['bot', 'human', 'human']);
    expect(lobby.slotOfUser(friend)).not.toBeNull();
    expect(lobby.seatOf(lobby.slotOfToken('friend') ?? -1)).toBe(2);
  });
});
