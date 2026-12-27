/**
 * Network audit r4 H1, M1: a member away from the results screen for longer than a reconnect window comes back into
 * the results room while it is open: a vote they gave counts again, and one they did not give can still be given.
 * Helpers as in match-room.rematch-drop.test.ts.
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
const PORT = 29_000 + (process.pid % 1000);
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

describe('back on the results screen after a long drop (network audit r4 H1, M1)', () => {
  it('a voter gone past the reconnect window is counted again once back, and goes into the rematch', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 8_000;
    MatchRoom.reconnectWindowSec = 1;
    const { players, seats } = await startedMatch(2, 2);
    const [a, b] = players as [Player, Player];
    const results = a.room.roomId;
    await surrender(b, at(seats, 1));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');

    a.room.send('rematch', { type: 'rematch' });
    await until(() => last(b, 'rematch'), 'broadcast');
    await a.room.leave(false);
    // Network audit r5 H1: past A's window A's vote still counts (B's vote now would start with A's seat in it).
    await new Promise((r) => setTimeout(r, 1_500));
    expect(last(b, 'rematch')?.of).toBe(2);

    const back = await rejoin(a, results);
    // A hears the running vote after its welcome, with its own vote in it.
    await until(() => last(back, 'welcome'), 'welcome A');
    const mine = await until(() => {
      const i = back.inbox.findIndex((m) => m.type === 'welcome');
      const after = back.inbox.slice(i + 1).find((m) => m.type === 'rematch');
      return after?.type === 'rematch' ? after : undefined;
    }, 'rematch after the welcome');
    expect(mine.ready).toEqual([seats[0]]);
    expect(mine.of).toBe(2);
    await until(() => (last(b, 'rematch')?.of === 2 ? true : undefined), 'of = 2 for B');

    b.room.send('rematch', { type: 'rematch' });
    const room = await until(() => last(b, 'rematchRoom'), 'rematchRoom B');
    expect((await until(() => last(back, 'rematchRoom'), 'rematchRoom A')).roomId).toBe(
      room.roomId,
    );
    const a2 = await rejoin(a, room.roomId);
    const st = await until(() => last(a2, 'state'), 'state A2');
    expect(st.state.seats.every((s) => s.playerRef.startsWith('human-'))).toBe(true);
    for (const p of [back, b, a2]) await p.room.leave();
  });

  it('a member gone past the window without voting can still vote once back', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 8_000;
    MatchRoom.reconnectWindowSec = 1;
    const { players, seats } = await startedMatch(2, 2);
    const [a, b] = players as [Player, Player];
    const results = a.room.roomId;
    await surrender(b, at(seats, 1));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    await a.room.leave(false);
    await new Promise((r) => setTimeout(r, 1_500));

    const back = await rejoin(a, results);
    await until(() => last(back, 'welcome'), 'welcome A');
    back.room.send('rematch', { type: 'rematch' });
    await until(() => (last(b, 'rematch')?.ready.length === 1 ? true : undefined), 'A ready');
    b.room.send('rematch', { type: 'rematch' });
    const room = await until(() => last(back, 'rematchRoom'), 'rematchRoom A');
    expect(last(b, 'rematchRoom')?.roomId).toBe(room.roomId);
    for (const p of [back, b]) await p.room.leave();
  });
});
