/**
 * #99 «Реванш разом» (D19) on a real server with guest sessions: a friend accepted into the rematch of a match with
 * a bot seat (only from half of the match clock, spec З35, or on the results screen), seat limits and blocks, and the friend seated in the
 * rematch room by user.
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
const PORT = 39_000 + (process.pid % 1000);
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
  MatchRoom.blocks = null;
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

async function sessionId(token: string): Promise<string> {
  const res = await fetch(`${ENDPOINT}/api/auth/get-session`, {
    headers: { authorization: `Bearer ${token}` },
  });
  return ((await res.json()) as { user: { id: string } }).user.id;
}

const asGuest = (id: string) => ({ userId: id, finishedMatches: 3, botLevel: null });

describe('«Реванш разом» (#99, D19)', () => {
  it('a friend accepted on the results screen is seated in the rematch with the ready member', async () => {
    MatchRoom.resultsWindowMs = 5_000;
    MatchRoom.rematchWindowMs = 300;
    const { players, seats } = await startedMatch(3, 2);
    const [a, b] = players as [Player, Player];
    const room = roomOf(a);
    // Round 1: the bot seat is «Покликати друга», not a rematch invite.
    expect(room.canInviteToRematch()).toBe(false);
    const friend = await guestUser();
    expect(await room.acceptRematchGuest(asGuest(friend.id))).toBe(false);

    await surrender(b, at(seats, 1));
    await surrender(a, at(seats, 0));
    await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
    expect(room.canInviteToRematch()).toBe(true);
    expect(room.table).toEqual({ taken: 2, seats: 3 });
    expect(room.isMatchPerson(await sessionId(a.token))).toBe(true);
    expect(room.holdsSeat(friend.id)).toBe(false);
    expect(await room.acceptRematchGuest(asGuest(friend.id))).toBe(true);
    // An accepted friend counts as holding a seat (no account deletion meanwhile, #109).
    expect(room.holdsSeat(friend.id)).toBe(true);
    // Twice is fine; a member of the match is no guest; one bot seat = one guest.
    expect(await room.acceptRematchGuest(asGuest(friend.id))).toBe(true);
    const other = await guestUser();
    expect(await room.acceptRematchGuest(asGuest(other.id))).toBe(false);
    expect(room.canInviteToRematch()).toBe(false);
    expect(room.table).toEqual({ taken: 3, seats: 3 });
    expect(room.rematchGuestStatus(friend.id)).toBe('waiting');
    expect(room.rematchGuestStatus(other.id)).toBe('gone');

    a.room.send('rematch', { type: 'rematch' });
    const next = await until(() => last(a, 'rematchRoom'), 'rematchRoom A');
    expect(room.rematchGuestStatus(friend.id)).toEqual({ roomId: next.roomId });
    expect(MatchRoom.rematchGuestRoom(a.room.roomId, friend.id)).toBe(next.roomId);
    expect(MatchRoom.rematchGuestRoom(a.room.roomId, other.id)).toBeNull();

    const join = async (token: string): Promise<Player> =>
      track(
        token,
        await client(token).joinById(next.roomId, {
          protocolVersion: PROTOCOL_VERSION,
          matchId: next.roomId,
        }),
      );
    const [a2, f2] = await Promise.all([join(a.token), join(friend.token)]);
    const [wa, wf] = await Promise.all([
      until(() => last(a2, 'welcome'), 'welcome A2'),
      until(() => last(f2, 'welcome'), 'welcome friend'),
    ]);
    expect(wf.seat).not.toBeNull();
    expect(new Set([wa.seat, wf.seat]).size).toBe(2);
    const st = await until(() => last(f2, 'state'), 'state friend');
    expect(st.state.seats.filter((s) => s.playerRef.startsWith('human-'))).toHaveLength(2);
    expect(st.state.seats.filter((s) => s.playerRef.startsWith('bot-'))).toHaveLength(1);
    for (const p of [a, b, a2, f2]) await p.room.leave();
  });

  it('no rematch: the friend learns it is gone; a block with a member refuses the friend', async () => {
    MatchRoom.resultsWindowMs = 400;
    MatchRoom.rematchWindowMs = 300;
    const { players, seats } = await startedMatch(4, 2);
    const [a, b] = players as [Player, Player];
    const room = roomOf(a);
    const matchId = a.room.roomId;
    const blocked = await guestUser();
    const friend = await guestUser();
    MatchRoom.blocks = {
      blockedAmong: async (userId, others) => (userId === blocked.id ? [...others] : []),
    };
    try {
      await surrender(b, at(seats, 1));
      await surrender(a, at(seats, 0));
      await until(() => (last(a, 'state')?.state.status === 'finished' ? true : undefined), 'end');
      expect(await room.acceptRematchGuest(asGuest(blocked.id))).toBe(false);
      expect(await room.acceptRematchGuest(asGuest(friend.id))).toBe(true);
      expect(room.rematchGuestStatus(friend.id)).toBe('waiting');
      await Promise.all([a.closed, b.closed]);
      expect(room.rematchGuestStatus(friend.id)).toBe('gone');
      expect(MatchRoom.rematchGuestRoom(matchId, friend.id)).toBeNull();
    } finally {
      MatchRoom.blocks = null;
    }
  });
});
