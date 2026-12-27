/**
 * Network audit r2 N6: a member who pressed «Реванш» and lost the socket for a moment still goes to the rematch, and
 * hears where it is once back. Helpers as in match-room.rematch.test.ts.
 */
import { randomUUID } from 'node:crypto';
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { parseRematchBody } from './deploy/rematch-elsewhere.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { REMATCH_WINDOW_MS, RESULTS_WINDOW_MS } from './rematch.ts';
import { BOT_DELAY_MS } from './room-bots.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 27_000 + (process.pid % 1000);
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

describe('rematch after a short drop (network audit r2 N6)', () => {
  it('a voter who dropped is counted, goes into the rematch and is told the room when back', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 8_000;
    MatchRoom.reconnectWindowSec = 3;
    const { players, seats } = await startedMatch(2, 2);
    const [a, b] = players as [Player, Player];
    const results = a.room.roomId;
    await surrender(b, at(seats, 1));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');

    a.room.send('rematch', { type: 'rematch' });
    await until(() => last(b, 'rematch'), 'broadcast');
    await a.room.leave(false);
    await new Promise((r) => setTimeout(r, 200));
    // A is gone for the moment but already voted: still 1 of 2, not 1 of 1.
    const counted = last(b, 'rematch');
    expect(counted?.of).toBe(2);
    expect(counted?.ready).toEqual([seats[0]]);

    b.room.send('rematch', { type: 'rematch' });
    const room = await until(() => last(b, 'rematchRoom'), 'rematchRoom B');

    const back = await rejoin(a, results);
    expect(
      (await until(() => last(back, 'rematchRoom'), 'rematchRoom A after the drop')).roomId,
    ).toBe(room.roomId);
    const [a2, b2] = await Promise.all([rejoin(a, room.roomId), rejoin(b, room.roomId)]);
    const st = await until(() => last(a2, 'state'), 'state A2');
    expect(st.state.seats.every((s) => s.playerRef.startsWith('human-'))).toBe(true);
    expect(
      new Set([last(a2, 'welcome')?.seat, (await until(() => last(b2, 'welcome'), 'B2')).seat])
        .size,
    ).toBe(2);
    for (const p of [back, b, a2, b2]) await p.room.leave();
  });

  it('a voter gone longer than a reconnect window keeps its vote and its seat (network audit r5 H1)', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 8_000;
    MatchRoom.reconnectWindowSec = 1;
    const { players, seats } = await startedMatch(3, 3);
    const [a, b, c] = players as [Player, Player, Player];
    await surrender(b, at(seats, 1));
    await surrender(c, at(seats, 2));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    a.room.send('rematch', { type: 'rematch' });
    b.room.send('rematch', { type: 'rematch' });
    await until(() => (last(c, 'rematch')?.ready.length === 2 ? true : undefined), '2 ready');
    await a.room.leave(false);
    // After A's window the vote still counts A; C's vote then starts at once, with A's seat in the rematch.
    await new Promise((r) => setTimeout(r, 1_500));
    expect(last(b, 'rematch')?.of).toBe(3);
    c.room.send('rematch', { type: 'rematch' });
    const room = await until(() => last(c, 'rematchRoom'), 'rematchRoom C');
    expect(last(b, 'rematchRoom')).toBeDefined();
    const a2 = await rejoin(a, room.roomId);
    expect((await until(() => last(a2, 'welcome'), 'welcome A2')).seat).not.toBeNull();
    for (const p of [b, c, a2]) await p.room.leave();
  });
});

describe('rematch after leaving on purpose (network audit r2 N6)', () => {
  it('a voter who went to the hub is not counted and not taken', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 8_000;
    MatchRoom.reconnectWindowSec = 30;
    const { players, seats } = await startedMatch(3, 3);
    const [a, b, c] = players as [Player, Player, Player];
    await surrender(b, at(seats, 1));
    await surrender(c, at(seats, 2));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    a.room.send('rematch', { type: 'rematch' });
    await until(() => last(b, 'rematch'), 'broadcast');
    await a.room.leave(true);
    // At once, not after a reconnect window.
    await until(() => (last(b, 'rematch')?.of === 2 ? true : undefined), 'of = 2', 100);
    b.room.send('rematch', { type: 'rematch' });
    c.room.send('rematch', { type: 'rematch' });
    const room = await until(() => last(b, 'rematchRoom'), 'rematchRoom B');
    const b2 = await rejoin(b, room.roomId);
    const st = await until(() => last(b2, 'state'), 'state B2');
    expect(st.state.seats.filter((s) => s.playerRef.startsWith('bot-'))).toHaveLength(1);
    for (const p of [b, c, b2]) await p.room.leave();
  });
});

describe('rematch on a draining server (network audit r2 N5)', () => {
  it('the room is made by the server that takes new rooms, from a body it can check', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 8_000;
    MatchRoom.reconnectWindowSec = 3;
    const { players, seats } = await startedMatch(2, 2);
    const [a, b] = players as [Player, Player];
    await surrender(b, at(seats, 1));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    const sent: unknown[] = [];
    // The peer of the VPS: here the same process, which stops draining only to make the room.
    MatchRoom.rematchElsewhere = async (pending) => {
      const body: unknown = JSON.parse(JSON.stringify(pending));
      sent.push(body);
      const parsed = parseRematchBody(body);
      if (parsed === null) throw new Error('the peer would refuse this body');
      MatchRoom.deployDraining = false;
      try {
        return await MatchRoom.createRematchHere(parsed);
      } finally {
        MatchRoom.deployDraining = true;
      }
    };
    MatchRoom.deployDraining = true;
    try {
      a.room.send('rematch', { type: 'rematch' });
      b.room.send('rematch', { type: 'rematch' });
      const room = await until(() => last(a, 'rematchRoom'), 'rematchRoom A');
      expect(last(b, 'rematchRoom')?.roomId).toBe(room.roomId);
      expect(sent).toHaveLength(1);
      MatchRoom.deployDraining = false;
      const a2 = await rejoin(a, room.roomId);
      expect((await until(() => last(a2, 'welcome'), 'welcome A2')).matchId).toBe(room.roomId);
      for (const p of [a, b, a2]) await p.room.leave();
    } finally {
      MatchRoom.deployDraining = false;
      MatchRoom.rematchElsewhere = null;
    }
  });

  it('a rematch that could not be made is told to the voters, and «Реванш» works again', async () => {
    MatchRoom.resultsWindowMs = 10_000;
    MatchRoom.rematchWindowMs = 8_000;
    MatchRoom.reconnectWindowSec = 3;
    const { players, seats } = await startedMatch(2, 2);
    const [a, b] = players as [Player, Player];
    await surrender(b, at(seats, 1));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    let calls = 0;
    // The first ask fails like a peer that did not answer; the second one makes the room.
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
      p.inbox.some(
        (m) => m.type === 'notice' && m.notice.kind === 'rematchFailed' && m.notice.again,
      )
        ? true
        : undefined;
    try {
      a.room.send('rematch', { type: 'rematch' });
      b.room.send('rematch', { type: 'rematch' });
      await until(() => failed(a), 'rematchFailed A');
      await until(() => failed(b), 'rematchFailed B');
      expect(last(a, 'rematchRoom')).toBeUndefined();
      // The vote is open again: the same press starts it this time.
      a.room.send('rematch', { type: 'rematch' });
      b.room.send('rematch', { type: 'rematch' });
      const room = await until(() => last(a, 'rematchRoom'), 'rematchRoom A');
      expect(last(b, 'rematchRoom')?.roomId).toBe(room.roomId);
      expect(calls).toBe(2);
      for (const p of [a, b]) await p.room.leave();
    } finally {
      MatchRoom.deployDraining = false;
      MatchRoom.rematchElsewhere = null;
    }
  });

  it('after the last failed try every seat is told it is over, and the results room closes', async () => {
    MatchRoom.resultsWindowMs = 1_500;
    MatchRoom.rematchWindowMs = 1_000;
    MatchRoom.reconnectWindowSec = 3;
    const { players, seats } = await startedMatch(2, 2);
    const [a, b] = players as [Player, Player];
    await surrender(b, at(seats, 1));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    let calls = 0;
    MatchRoom.rematchElsewhere = () => {
      calls += 1;
      return Promise.reject(new Error('no database'));
    };
    MatchRoom.deployDraining = true;
    const fails = (p: Player): boolean[] =>
      p.inbox.flatMap((m) =>
        m.type === 'notice' && m.notice.kind === 'rematchFailed' ? [m.notice.again] : [],
      );
    try {
      for (let i = 0; i < 3; i += 1) {
        // Only A votes: B, who did not press, hears each failure too.
        a.room.send('rematch', { type: 'rematch' });
        await until(() => (fails(b).length === i + 1 ? true : undefined), `failure ${i + 1}`);
      }
      expect(calls).toBe(3);
      expect(fails(a)).toEqual([true, true, false]);
      expect(fails(b)).toEqual([true, true, false]);
      const timeout = new Promise<number>((r) => setTimeout(() => r(-1), 5_000));
      expect(await Promise.race([a.closed, timeout])).not.toBe(-1);
    } finally {
      MatchRoom.deployDraining = false;
      MatchRoom.rematchElsewhere = null;
    }
  });
});
