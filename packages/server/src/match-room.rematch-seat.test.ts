/**
 * Network audit r5 H1, H2 (spec §25 З345, З346): the rows of the rematch state table in
 * docs/product/changes/z345-rematch-seat-kept.md that the room decides. A voter keeps its vote and its seat however
 * long it is away, unless it went to the hub; a rematch starts only when a ready voter is there; a draining machine
 * holds a finished match for its results room and no longer. Helpers as in match-room.rematch-return.test.ts.
 */
import { randomUUID } from 'node:crypto';
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC, REMATCH_CREATE_ALLOWANCE_MS } from './match-room.ts';
import { REMATCH_WINDOW_MS, RESULTS_WINDOW_MS } from './rematch.ts';
import { BOT_DELAY_MS } from './room-bots.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 23_000 + (process.pid % 1000);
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

describe('rematch state table (network audit r5 H1)', () => {
  it('row 5: voted, away past the window, the friend agrees before the return: the voter keeps its seat', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 8_000;
    MatchRoom.reconnectWindowSec = 1;
    const { players, seats, results } = await finished(2);
    const [a, b] = players as [Player, Player];
    a.room.send('rematch', { type: 'rematch' });
    await until(() => (last(b, 'rematch')?.ready.length === 1 ? true : undefined), 'A ready');
    await a.room.leave(false);
    await sleep(1_500);
    // A is still counted: «1 з 2 готові» for B, and B's vote starts the rematch at once with A's seat in it.
    expect(last(b, 'rematch')?.of).toBe(2);
    b.room.send('rematch', { type: 'rematch' });
    const room = await until(() => last(b, 'rematchRoom'), 'rematchRoom B');

    // A comes back to the results room and is told where the rematch is.
    const back = await rejoin(a, results);
    expect((await until(() => last(back, 'rematchRoom'), 'rematchRoom A')).roomId).toBe(
      room.roomId,
    );
    const a2 = await rejoin(a, room.roomId);
    const welcome = await until(() => last(a2, 'welcome'), 'welcome A2');
    expect(welcome.seat).not.toBeNull();
    const st = await until(() => last(a2, 'state'), 'state A2');
    expect(st.state.seats.every((s) => s.playerRef.startsWith('human-'))).toBe(true);
    expect(seats).toHaveLength(2);
    for (const p of [back, b, a2]) await p.room.leave();
  });

  it('row 6: voted and closed the tab (never back on the results): the seat waits in the rematch', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 8_000;
    MatchRoom.reconnectWindowSec = 1;
    const { players } = await finished(3);
    const [a, b, c] = players as [Player, Player, Player];
    a.room.send('rematch', { type: 'rematch' });
    await until(() => (last(b, 'rematch')?.ready.length === 1 ? true : undefined), 'A ready');
    await a.room.leave(false);
    await sleep(1_500);
    b.room.send('rematch', { type: 'rematch' });
    await until(() => (last(c, 'rematch')?.ready.length === 2 ? true : undefined), '2 ready');
    expect(last(c, 'rematch')?.of).toBe(3);
    c.room.send('rematch', { type: 'rematch' });
    const room = await until(() => last(c, 'rematchRoom'), 'rematchRoom C');
    // From the hub: the rematch room is the match A can come back to, and the rejoin takes A's seat.
    const a2 = await rejoin(a, room.roomId);
    expect((await until(() => last(a2, 'welcome'), 'welcome A2')).seat).not.toBeNull();
    for (const p of [b, c, a2]) await p.room.leave();
  });

  it('row 7: voted, away, nobody else agrees: no rematch at the deadline', async () => {
    MatchRoom.resultsWindowMs = 4_000;
    MatchRoom.rematchWindowMs = 2_500;
    MatchRoom.reconnectWindowSec = 1;
    const { players, results } = await finished(2);
    const [a, b] = players as [Player, Player];
    a.room.send('rematch', { type: 'rematch' });
    await until(() => last(b, 'rematch'), 'broadcast');
    await a.room.leave(false);
    // The results room closes at its end with no rematch: nobody present asked for one.
    expect(await b.closed).toBeGreaterThan(0);
    expect(last(b, 'rematchRoom')).toBeUndefined();
    expect([...MatchRoom.live].some((r) => r.roomId === results)).toBe(false);
  });

  it('row 8: voted, away, the friend went to the hub; back before the deadline: the rematch starts', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 6_000;
    MatchRoom.reconnectWindowSec = 1;
    const { players, results } = await finished(2);
    const [a, b] = players as [Player, Player];
    a.room.send('rematch', { type: 'rematch' });
    await until(() => last(b, 'rematch'), 'broadcast');
    await a.room.leave(false);
    await sleep(1_300);
    // B leaves on purpose: A is the only one counted, and away, so nothing starts without A.
    await b.room.leave(true);
    await sleep(300);
    expect(roomOf(results)).toBeDefined();
    const back = await rejoin(a, results);
    await until(() => last(back, 'rematchRoom'), 'rematchRoom A');
    await back.room.leave();
  });

  it('row 9: voted, then «На головну»: the vote is withdrawn, the friend starts without it', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 8_000;
    MatchRoom.reconnectWindowSec = 1;
    const { players } = await finished(2);
    const [a, b] = players as [Player, Player];
    a.room.send('rematch', { type: 'rematch' });
    await until(() => last(b, 'rematch'), 'broadcast');
    await a.room.leave(true);
    await until(() => (last(b, 'rematch')?.of === 1 ? true : undefined), 'of = 1');
    b.room.send('rematch', { type: 'rematch' });
    const room = await until(() => last(b, 'rematchRoom'), 'rematchRoom B');
    const b2 = await rejoin(b, room.roomId);
    const st = await until(() => last(b2, 'state'), 'state B2');
    expect(st.state.seats.filter((s) => s.playerRef.startsWith('bot-'))).toHaveLength(1);
    for (const p of [b, b2]) await p.room.leave();
  });

  it('row 3: not voted, away past the window: still waited for, the friend starts at the deadline (З356)', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 3_000;
    MatchRoom.reconnectWindowSec = 1;
    const { players } = await finished(2);
    const [a, b] = players as [Player, Player];
    await a.room.leave(false);
    await sleep(1_500);
    b.room.send('rematch', { type: 'rematch' });
    await until(() => last(b, 'rematch'), 'broadcast');
    await sleep(1_000);
    // A did not leave on purpose, so nothing starts early without A.
    expect(last(b, 'rematchRoom')).toBeUndefined();
    await until(() => last(b, 'rematchRoom'), 'rematchRoom B at the deadline', 400);
    await b.room.leave();
  });
});

describe('a finished match on a draining machine (network audit r5 H2)', () => {
  it('holds the machine for the results room and the vote, never past the longest window', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 8_000;
    MatchRoom.reconnectWindowSec = 1;
    const { players, results } = await finished(2);
    const [a, b] = players as [Player, Player];
    const room = roomOf(results);
    const end = Date.now();
    const before = room.deadlineAt() ?? 0;
    expect(before).toBeGreaterThan(end);
    expect(before).toBeLessThanOrEqual(end + 10_000 + REMATCH_CREATE_ALLOWANCE_MS);
    a.room.send('rematch', { type: 'rematch' });
    await until(() => last(b, 'rematch'), 'broadcast');
    const voting = room.deadlineAt() ?? 0;
    expect(voting).toBeGreaterThanOrEqual(before);
    expect(voting).toBeLessThanOrEqual(end + 18_000 + REMATCH_CREATE_ALLOWANCE_MS);
    b.room.send('rematch', { type: 'rematch' });
    await until(() => last(b, 'rematchRoom'), 'rematchRoom B');
    // Decided and made: nothing holds the machine any more.
    await until(() => (room.deadlineAt() === 0 ? true : undefined), 'released');
    for (const p of [a, b]) await p.room.leave();
  });
});
