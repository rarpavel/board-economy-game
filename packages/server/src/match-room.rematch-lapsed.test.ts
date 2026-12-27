/**
 * Backlog C05 (spec §25 З481, D711): one person voted for the rematch and dropped for longer than the reconnect
 * window, nobody else voted: the vote lapses with no rematch. The others then get a count with no ready seat, so their
 * results do not say «Реванш почався без тебе». Helpers as in match-room.rematch-grace.test.ts.
 */
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { REMATCH_WINDOW_MS, RESULTS_WINDOW_MS } from './rematch.ts';
import { BOT_DELAY_MS } from './room-bots.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

/** A port the OS has just given out (tech-lead audit r1 M1). */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

type Msg = ServerMessage;
let ENDPOINT = '';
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
  const port = await freePort();
  ENDPOINT = `http://127.0.0.1:${port}`;
  server = createGameServer({ auth });
  await server.listen(port);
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

describe('a vote that lapses (backlog C05)', () => {
  it('A votes and is gone past the reconnect window, B never votes: B gets a count with no ready seat', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 2_500;
    MatchRoom.reconnectWindowSec = 1;
    const { players, seats } = await finished(2);
    const [a, b] = players as [Player, Player];
    a.room.send('rematch', { type: 'rematch' });
    const before = await until(
      () => (last(b, 'rematch')?.ready.length === 1 ? last(b, 'rematch') : undefined),
      'A ready',
    );
    expect(before.ready).toEqual([at(seats, 0)]);
    await a.room.leave(false);
    // Past A's reconnect window and the deadline: nobody who voted is present, no rematch.
    const after = await until(
      () => (last(b, 'rematch')?.ready.length === 0 ? last(b, 'rematch') : undefined),
      'lapsed count',
      600,
    );
    expect(after.msLeft).toBe(0);
    await sleep(200);
    expect(last(b, 'rematchRoom')).toBeUndefined();
  });

  it('a vote that starts the rematch keeps its ready seats in the count', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 1_500;
    MatchRoom.reconnectWindowSec = 1;
    const { players, seats } = await finished(2);
    const [a, b] = players as [Player, Player];
    a.room.send('rematch', { type: 'rematch' });
    await until(() => last(a, 'rematchRoom'), 'rematchRoom A', 600);
    expect(b.inbox.some((m) => m.type === 'rematch' && m.ready.length === 0)).toBe(false);
    expect(last(b, 'rematch')?.ready).toEqual([at(seats, 0)]);
  });
});
