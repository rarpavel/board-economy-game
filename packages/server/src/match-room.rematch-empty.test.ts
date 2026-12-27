/**
 * Network audit r6 H2, M2 (spec §25 З349): the results room lives to the end of its windows with nobody on the line.
 * Before the first vote a blip of everyone (one Wi-Fi, or a reload against bots) does not close the vote; a voter
 * away and the others gone home still find the room. Rows 13–15 of the table in z345. Helpers as in
 * match-room.rematch-seat.test.ts.
 */
import { randomUUID } from 'node:crypto';
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { REMATCH_WINDOW_MS, RESULTS_WINDOW_MS } from './rematch.ts';
import { BOT_DELAY_MS } from './room-bots.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 24_000 + (process.pid % 1000);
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
  await server.gracefullyShutdown(false);
});

interface Player {
  readonly token: string;
  readonly room: Room;
  readonly inbox: Msg[];
  readonly closed: Promise<number>;
}

async function guest(): Promise<string> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  return ((await res.json()) as { token: string }).token;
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

function rejoin(p: Player, roomId: string): Promise<Player> {
  return client(p.token)
    .joinById(roomId, { protocolVersion: PROTOCOL_VERSION, matchId: roomId })
    .then((r) => track(p.token, r));
}

function roomOf(id: string): MatchRoom {
  const room = [...MatchRoom.live].find((r) => r.roomId === id);
  if (room === undefined) throw new Error('no live room');
  return room;
}

async function finished(
  people: number,
): Promise<{ players: Player[]; seats: number[]; results: string }> {
  const { players, seats } = await startedMatch(people, people);
  for (let i = 1; i < people; i++) await surrender(at(players, i), at(seats, i));
  const a = at(players, 0);
  await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
  return { players, seats, results: a.room.roomId };
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe('the results room with nobody on the line (network audit r6 H2, M2)', () => {
  it('row 13: everyone drops before any vote; back within the minute, «Реванш» still works', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 6_000;
    MatchRoom.reconnectWindowSec = 1;
    const { players, results } = await finished(2);
    const [a, b] = players as [Player, Player];
    await Promise.all([a.room.leave(false), b.room.leave(false)]);
    await sleep(1_500);
    expect(roomOf(results)).toBeDefined();
    const a2 = await rejoin(a, results);
    const b2 = await rejoin(b, results);
    await until(() => last(b2, 'welcome'), 'welcome B2');
    a2.room.send('rematch', { type: 'rematch' });
    await until(() => (last(b2, 'rematch')?.ready.length === 1 ? true : undefined), 'A ready');
    b2.room.send('rematch', { type: 'rematch' });
    const room = await until(() => last(a2, 'rematchRoom'), 'rematchRoom A');
    expect(last(b2, 'rematchRoom')?.roomId).toBe(room.roomId);
    for (const p of [a2, b2]) await p.room.leave();
  });

  it('row 14: alone against bots, a reload on the results: «Реванш» still works', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 6_000;
    MatchRoom.reconnectWindowSec = 1;
    const { players, seats } = await startedMatch(2, 1);
    const a = at(players, 0);
    const results = a.room.roomId;
    await surrender(a, at(seats, 0));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    await a.room.leave(false);
    await sleep(1_500);
    const a2 = await rejoin(a, results);
    await until(() => last(a2, 'welcome'), 'welcome A2');
    a2.room.send('rematch', { type: 'rematch' });
    await until(() => last(a2, 'rematchRoom'), 'rematchRoom A');
    expect(last(a2, 'rejected')).toBeUndefined();
    await a2.room.leave();
  });

  it('row 8 (M2): voted and away, the last one on the screen went home: the empty room waits for the voter', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 6_000;
    MatchRoom.reconnectWindowSec = 1;
    const { players, results } = await finished(2);
    const [a, b] = players as [Player, Player];
    a.room.send('rematch', { type: 'rematch' });
    await until(() => last(b, 'rematch'), 'broadcast');
    await a.room.leave(false);
    await sleep(1_300);
    await b.room.leave(true);
    // Nobody is in the room now; it stays for A's vote.
    await sleep(1_500);
    expect(roomOf(results)).toBeDefined();
    const back = await rejoin(a, results);
    await until(() => last(back, 'rematchRoom'), 'rematchRoom A');
    await back.room.leave();
  });

  it('row 15: everyone went home before any vote: the room goes at once', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 6_000;
    MatchRoom.reconnectWindowSec = 1;
    const { players, results } = await finished(2);
    const [a, b] = players as [Player, Player];
    await Promise.all([a.room.leave(true), b.room.leave(true)]);
    await until(
      () => ([...MatchRoom.live].some((r) => r.roomId === results) ? undefined : true),
      'results room gone',
    );
  });

  it('an empty room nobody comes back to goes at the end of the results window', async () => {
    MatchRoom.resultsWindowMs = 2_500;
    MatchRoom.rematchWindowMs = 2_000;
    MatchRoom.reconnectWindowSec = 1;
    const { players, results } = await finished(2);
    const [a, b] = players as [Player, Player];
    await Promise.all([a.room.leave(false), b.room.leave(false)]);
    await sleep(1_500);
    expect(roomOf(results)).toBeDefined();
    await until(
      () => ([...MatchRoom.live].some((r) => r.roomId === results) ? undefined : true),
      'results room gone',
    );
  });

  it('decided, then the last one leaves while a voter is within its reconnect window: the room waits for it', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 6_000;
    MatchRoom.reconnectWindowSec = 3;
    const { players, results } = await finished(2);
    const [a, b] = players as [Player, Player];
    a.room.send('rematch', { type: 'rematch' });
    await until(() => last(b, 'rematch'), 'broadcast');
    await a.room.leave(false);
    b.room.send('rematch', { type: 'rematch' });
    await until(() => last(b, 'rematchRoom'), 'rematchRoom B');
    await b.room.leave(true);
    await sleep(500);
    const back = await rejoin(a, results);
    await until(() => last(back, 'rematchRoom'), 'rematchRoom A');
    await back.room.leave();
  });
});
