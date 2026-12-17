/**
 * #93 decision 4 (rematch) and C14 / D243 («дограти проти бота») on a real server with guest sessions: the results
 * room, the vote window, the new room with the ready members and bots, late votes, and the play-on offer.
 */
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
const PORT = 33_000 + (process.pid % 1000);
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

describe('rematch (#93 decision 4)', () => {
  it('a vote before the end is refused with WRONG_PHASE', async () => {
    const { players } = await startedMatch(2, 2);
    const [a, b] = players as [Player, Player];
    a.room.send('rematch', { type: 'rematch' });
    expect((await until(() => last(a, 'rejected'), 'rejected')).code).toBe('WRONG_PHASE');
    await a.room.leave();
    await b.room.leave();
  });

  it('both ready: one new room at once, same seats count, both join it with their sessions', async () => {
    MatchRoom.resultsWindowMs = 5_000;
    MatchRoom.rematchWindowMs = 3_000;
    const { players, seats } = await startedMatch(2, 2);
    const [a, b] = players as [Player, Player];
    await surrender(b, at(seats, 1));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');

    a.room.send('rematch', { type: 'rematch' });
    const first = await until(() => last(b, 'rematch'), 'rematch broadcast');
    expect(first.ready).toEqual([seats[0]]);
    expect(first.of).toBe(2);
    expect(first.msLeft).toBeGreaterThan(0);
    expect(first.msLeft).toBeLessThanOrEqual(3_000);

    b.room.send('rematch', { type: 'rematch' });
    const [ra, rb] = await Promise.all([
      until(() => last(a, 'rematchRoom'), 'rematchRoom A'),
      until(() => last(b, 'rematchRoom'), 'rematchRoom B'),
    ]);
    expect(ra.roomId).toBe(rb.roomId);
    expect(ra.roomId).not.toBe(a.room.roomId);

    // Late vote after the decision: refused.
    a.room.send('rematch', { type: 'rematch' });
    await until(
      () =>
        a.inbox.some((m) => m.type === 'rejected' && m.code === 'WRONG_PHASE') ? true : undefined,
      'late vote refused',
    );

    const join = (p: Player): Promise<Player> =>
      client(p.token)
        .joinById(ra.roomId, { protocolVersion: PROTOCOL_VERSION, matchId: ra.roomId })
        .then((r) => track(p.token, r));
    const [a2, b2] = await Promise.all([join(a), join(b)]);
    const [wa, wb] = await Promise.all([
      until(() => last(a2, 'welcome'), 'welcome A2'),
      until(() => last(b2, 'welcome'), 'welcome B2'),
    ]);
    expect(wa.matchId).toBe(ra.roomId);
    expect(new Set([wa.seat, wb.seat]).size).toBe(2);
    const st = await until(() => last(a2, 'state'), 'state A2');
    expect(st.state.seats).toHaveLength(2);
    expect(st.state.seats.every((s) => s.playerRef.startsWith('human-'))).toBe(true);
    for (const p of [a, b, a2, b2]) await p.room.leave();
  });

  it('deadline with 1 of 3 ready: the rematch has that player and bots; the others get nothing', async () => {
    MatchRoom.resultsWindowMs = 5_000;
    MatchRoom.rematchWindowMs = 300;
    const { players, seats } = await startedMatch(3, 3);
    const [a, b, c] = players as [Player, Player, Player];
    await surrender(b, at(seats, 1));
    await surrender(c, at(seats, 2));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    c.room.send('rematch', { type: 'rematch' });
    const room = await until(() => last(c, 'rematchRoom'), 'rematchRoom C');
    await new Promise((r) => setTimeout(r, 100));
    expect(last(a, 'rematchRoom')).toBeUndefined();
    expect(last(b, 'rematchRoom')).toBeUndefined();
    const c2 = track(
      c.token,
      await client(c.token).joinById(room.roomId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId: room.roomId,
      }),
    );
    const st = await until(() => last(c2, 'state'), 'state C2');
    expect(st.state.seats).toHaveLength(3);
    expect(st.state.seats.filter((s) => s.playerRef.startsWith('bot-'))).toHaveLength(2);
    for (const p of [a, b, c, c2]) await p.room.leave();
  });

  it('a vote late in the results window: the room waits for the new room before it closes', async () => {
    MatchRoom.resultsWindowMs = 300;
    MatchRoom.rematchWindowMs = 400;
    const { players, seats } = await startedMatch(2, 2);
    const [a, b] = players as [Player, Player];
    await surrender(b, at(seats, 1));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    await new Promise((r) => setTimeout(r, 150));
    a.room.send('rematch', { type: 'rematch' });
    // The window ends after the 300 ms with only A ready: A still gets the new room before the close.
    const room = await until(() => last(a, 'rematchRoom'), 'rematchRoom A');
    expect(room.roomId).not.toBe(a.room.roomId);
    expect(await a.closed).toBeGreaterThan(0);
    expect(last(b, 'rematchRoom')).toBeUndefined();
  });

  it('a disconnected human is not counted: the connected ready ones start at once', async () => {
    MatchRoom.resultsWindowMs = 5_000;
    MatchRoom.rematchWindowMs = 3_000;
    const { players, seats } = await startedMatch(3, 3);
    const [a, b, c] = players as [Player, Player, Player];
    await surrender(b, at(seats, 1));
    await surrender(c, at(seats, 2));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    a.room.send('rematch', { type: 'rematch' });
    await until(() => last(b, 'rematch'), 'broadcast');
    await c.room.leave();
    const counted = await until(
      () => (last(a, 'rematch')?.of === 2 ? last(a, 'rematch') : undefined),
      'of = 2',
    );
    expect(counted.ready).toEqual([seats[0]]);
    b.room.send('rematch', { type: 'rematch' });
    await until(() => last(b, 'rematchRoom'), 'rematchRoom B');
    expect(last(a, 'rematchRoom')).toBeDefined();
    for (const p of [a, b]) await p.room.leave();
  });

  it('nobody ready: no new room, the results room closes after its window', async () => {
    MatchRoom.resultsWindowMs = 400;
    MatchRoom.rematchWindowMs = 300;
    const { players, seats } = await startedMatch(2, 2);
    const [a, b] = players as [Player, Player];
    const rooms = (await matchMaker.query({ name: MATCH_ROOM })).length;
    await surrender(b, at(seats, 1));
    await Promise.all([a.closed, b.closed]);
    expect(last(a, 'rematchRoom')).toBeUndefined();
    expect((await matchMaker.query({ name: MATCH_ROOM })).length).toBeLessThan(rooms);
  });
});

describe('«дограти проти бота» (C14, D243)', () => {
  it('the other person surrenders early: the remaining player gets the offer once', async () => {
    const { players, seats } = await startedMatch(4, 2);
    const [a, b] = players as [Player, Player];
    await surrender(b, at(seats, 1));
    const offer = await until(() => last(a, 'playOnOffer'), 'offer');
    expect(offer.seq).toBeGreaterThan(0);
    expect(last(b, 'playOnOffer')).toBeUndefined();
    await new Promise((r) => setTimeout(r, 200));
    expect(a.inbox.filter((m) => m.type === 'playOnOffer')).toHaveLength(1);
    await a.room.leave();
    await b.room.leave();
  });

  it('the other person leaves on purpose: the offer comes too', async () => {
    const { players } = await startedMatch(4, 2);
    const [a, b] = players as [Player, Player];
    await b.room.leave(true);
    await until(() => last(a, 'playOnOffer'), 'offer');
    await a.room.leave();
  });

  it('three people: no offer when one surrenders', async () => {
    const { players, seats } = await startedMatch(4, 3);
    const [a, b, c] = players as [Player, Player, Player];
    await surrender(b, at(seats, 1));
    await new Promise((r) => setTimeout(r, 200));
    expect(last(a, 'playOnOffer')).toBeUndefined();
    expect(last(c, 'playOnOffer')).toBeUndefined();
    for (const p of [a, b, c]) await p.room.leave();
  });
});
