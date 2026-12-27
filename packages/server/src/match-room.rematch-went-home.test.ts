/**
 * Network audit r7 M1, L3 (spec §25 З391, З392): whoever left on purpose is not waited for by the rematch, also one who
 * surrendered and pressed «На головну» before the end (wentHome), and also after a rematch that could not be made.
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
let ENDPOINT = '';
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

describe('who went home is not waited for (network audit r7 M1, L3)', () => {
  it('M1: surrendered and pressed «На головну» before the end: the two others start at once', async () => {
    MatchRoom.resultsWindowMs = 30_000;
    MatchRoom.rematchWindowMs = 20_000;
    MatchRoom.reconnectWindowSec = 1;
    const { players, seats } = await startedMatch(3, 3);
    const [a, b, c] = players as [Player, Player, Player];
    await surrender(c, at(seats, 2));
    await c.room.leave(true);
    await surrender(b, at(seats, 1));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    a.room.send('rematch', { type: 'rematch' });
    b.room.send('rematch', { type: 'rematch' });
    // Well before the 20 s deadline: C is not counted.
    const room = await until(() => last(a, 'rematchRoom'), 'rematchRoom A', 300);
    expect(last(b, 'rematchRoom')?.roomId).toBe(room.roomId);
    for (const p of [a, b]) await p.room.leave();
  });

  it('L3: after a rematch that could not be made, who went home from the results is still not waited for', async () => {
    MatchRoom.resultsWindowMs = 30_000;
    MatchRoom.rematchWindowMs = 20_000;
    MatchRoom.reconnectWindowSec = 1;
    const { players } = await finished(3);
    const [a, b, c] = players as [Player, Player, Player];
    // The winner was still in the game at the end, so only «На головну» on the results (rematchQuit) marks them.
    await a.room.leave(true);
    let calls = 0;
    MatchRoom.rematchElsewhere = async (pending) => {
      calls += 1;
      if (calls === 1) throw new Error('peer down');
      MatchRoom.deployDraining = false;
      try {
        return await MatchRoom.createRematchHere(pending);
      } finally {
        MatchRoom.deployDraining = true;
      }
    };
    MatchRoom.deployDraining = true;
    const failed = (p: Player): true | undefined =>
      p.inbox.some((m) => m.type === 'notice' && m.notice.kind === 'rematchFailed')
        ? true
        : undefined;
    try {
      b.room.send('rematch', { type: 'rematch' });
      c.room.send('rematch', { type: 'rematch' });
      await until(() => failed(b), 'rematchFailed B');
      b.room.send('rematch', { type: 'rematch' });
      c.room.send('rematch', { type: 'rematch' });
      const room = await until(() => last(c, 'rematchRoom'), 'rematchRoom C', 300);
      expect(last(b, 'rematchRoom')?.roomId).toBe(room.roomId);
      expect(calls).toBe(2);
      for (const p of [b, c]) await p.room.leave();
    } finally {
      MatchRoom.deployDraining = false;
      MatchRoom.rematchElsewhere = null;
    }
  });
});
