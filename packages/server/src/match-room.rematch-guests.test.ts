/** Spec §25 З466: the friend called into a rematch and the people at the table see each other's names. */
import { randomUUID } from 'node:crypto';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { REMATCH_WINDOW_MS, RESULTS_WINDOW_MS } from './rematch.ts';
import { BOT_DELAY_MS } from './room-bots.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 17_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = [
  'joined',
  'lobby',
  'welcome',
  'state',
  'timers',
  'events',
  'presence',
  'notice',
  'accepted',
  'rejected',
  'rematch',
  'rematchRoom',
  'rematchGuests',
  'playOnOffer',
];

let server: Server;
let auth: GameAuth;

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  MatchRoom.reconnectWindowSec = 1;
  MatchRoom.botDelayMs = 10;
  server = createGameServer({ auth });
  await server.listen(PORT);
});

afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.reconnectWindowSec = RECONNECT_WINDOW_SEC;
  MatchRoom.botDelayMs = BOT_DELAY_MS;
  MatchRoom.resultsWindowMs = RESULTS_WINDOW_MS;
  MatchRoom.rematchWindowMs = REMATCH_WINDOW_MS;
  MatchRoom.people = null;
  await server.gracefullyShutdown(false);
});

interface Player {
  readonly token: string;
  readonly room: Room;
  readonly inbox: Msg[];
  readonly closed: Promise<number>;
}

async function guest(): Promise<string> {
  return (await guestUser()).token;
}

async function guestUser(): Promise<{ token: string; id: string }> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  const body = (await res.json()) as { token: string; user: { id: string } };
  return { token: body.token, id: body.user.id };
}

function client(token: string): Client {
  const c = new Client(ENDPOINT);
  c.auth.token = token;
  return c;
}

function track(token: string, room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  const closed = new Promise<number>((r) => room.onLeave.once((code: number) => r(code)));
  return { token, room, inbox, closed };
}

async function until<T>(get: () => T | undefined, what: string, tries = 500): Promise<T> {
  for (let i = 0; i < tries; i++) {
    const v = get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}

function last<T extends Msg['type']>(p: Player, type: T): Extract<Msg, { type: T }> | undefined {
  for (let i = p.inbox.length - 1; i >= 0; i--) {
    const m = p.inbox[i];
    if (m?.type === type) return m as Extract<Msg, { type: T }>;
  }
  return undefined;
}

function at<T>(xs: readonly T[], i: number): T {
  const x = xs[i];
  if (x === undefined) throw new Error(`no item ${i}`);
  return x;
}

function act(p: Player, seat: number, action: unknown): void {
  p.room.send('action', { clientActionId: randomUUID(), seatId: seat, action });
}

/** A started match of `people` guests in a room of `seats`; every human has picked its role. */
async function startedMatch(
  seats: number,
  people: number,
): Promise<{ players: Player[]; seats: number[] }> {
  const tokens = await Promise.all(Array.from({ length: people }, () => guest()));
  const first = at(tokens, 0);
  const host = track(
    first,
    await client(first).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats }),
  );
  const code = (await until(() => last(host, 'lobby'), 'lobby')).code;
  const players = [host];
  for (const t of tokens.slice(1)) {
    players.push(
      track(t, await client(t).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code })),
    );
  }
  await until(
    () => (last(host, 'lobby')?.members.length === people ? true : undefined),
    'everyone in',
  );
  host.room.send('host', { type: 'start' });
  const mySeats: number[] = [];
  for (const p of players) {
    const seat = (await until(() => last(p, 'welcome'), 'welcome')).seat;
    if (seat === null) throw new Error('no seat');
    mySeats.push(seat);
    const st = await until(() => last(p, 'state'), 'state');
    const role = st.state.rolePick?.offers[seat]?.[0];
    act(p, seat, { type: 'PICK_ROLE', role });
  }
  await until(
    () => (players.every((p) => last(p, 'state')?.state.status === 'playing') ? true : undefined),
    'playing',
  );
  return { players, seats: mySeats };
}

/** Surrenders until the match is over (each refused FORFEIT is retried on the next state). */
async function surrender(p: Player, seat: number): Promise<void> {
  for (let i = 0; i < 200; i++) {
    act(p, seat, { type: 'FORFEIT' });
    await new Promise((r) => setTimeout(r, 20));
    const st = last(p, 'state')?.state;
    if (st?.seats.find((s) => s.seat === seat)?.status !== 'active') return;
  }
  throw new Error('surrender never accepted');
}

function roomOf(p: Player): MatchRoom {
  const r = matchMaker.getLocalRoomById(p.room.roomId);
  if (!(r instanceof MatchRoom)) throw new Error('no local room');
  return r;
}

const asGuest = (id: string) => ({ userId: id, finishedMatches: 3, botLevel: null });

describe('a rematch guest and the table (З466)', () => {
  it('every seat hears who joins, the guest hears who is there and how long the vote runs', async () => {
    MatchRoom.resultsWindowMs = 5_000;
    const { players, seats } = await startedMatch(3, 2);
    const [a, b] = players as [Player, Player];
    const room = roomOf(a);
    const friend = await guestUser();
    const scopes: string[] = [];
    MatchRoom.people = async (ids, scope) => {
      scopes.push(scope);
      return new Map(ids.map((id) => [id, { nick: id === friend.id ? 'Леся' : null, tag: null }]));
    };
    expect(room.rematchGuestTable().endsInMs).toBeNull();

    await surrender(b, at(seats, 1));
    await surrender(a, at(seats, 0));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    expect(last(a, 'rematchGuests')).toBeUndefined();
    expect(await room.acceptRematchGuest(asGuest(friend.id))).toBe(true);
    for (const p of [a, b]) {
      const said = await until(() => last(p, 'rematchGuests'), 'rematchGuests');
      expect(said.nicks).toEqual(['Леся']);
    }
    // A 13–17 friend's alias is the one of this match (D431).
    expect(scopes).toContain(room.aliasScope);
    const { endsInMs } = room.rematchGuestTable();
    expect(endsInMs).toBeGreaterThan(0);
    expect(endsInMs).toBeLessThanOrEqual(5_000);
    for (const p of [a, b]) await p.room.leave();
  });

  it('a name that cannot be read is null; the friend is still announced', async () => {
    MatchRoom.resultsWindowMs = 5_000;
    const { players, seats } = await startedMatch(3, 2);
    const [a, b] = players as [Player, Player];
    MatchRoom.people = async () => {
      throw new Error('db down');
    };
    await surrender(b, at(seats, 1));
    await surrender(a, at(seats, 0));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    const friend = await guestUser();
    expect(await roomOf(a).acceptRematchGuest(asGuest(friend.id))).toBe(true);
    const said = await until(() => last(a, 'rematchGuests'), 'rematchGuests');
    expect(said.nicks).toEqual([null]);
    for (const p of [a, b]) await p.room.leave();
  });
});
