/**
 * Retention audit r3 M1 (spec §25 З269) on a real server: a seat whose match gave no XP because a bot played for it
 * gets `xpZero`, a seat with XP gets `matchRewards` only, and a member who comes back to the results hears it again.
 */
import { randomUUID } from 'node:crypto';
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { LEAGUE_POLL_MS, MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { RESULTS_WINDOW_MS } from './rematch.ts';
import { BOT_DELAY_MS } from './room-bots.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 14_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = ['lobby', 'welcome', 'state', 'matchRewards', 'xpZero', 'rejected'];

let server: Server;
let auth: GameAuth;
let answers: Array<
  | ReadonlyArray<{
      seat: number;
      points: number | null;
      rewards?: { xp: number; level: number | null; unlocked: readonly string[] };
      byBot?: true;
    }>
  | null
  | Error
> = [];

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  MatchRoom.reconnectWindowSec = 1;
  MatchRoom.botDelayMs = 10;
  MatchRoom.resultsWindowMs = 10_000;
  MatchRoom.leaguePollMs = [30, 30, 30, 30];
  MatchRoom.leaguePoints = async () => {
    const a = answers.shift() ?? null;
    if (a instanceof Error) throw a;
    return a;
  };
  server = createGameServer({ auth });
  await server.listen(PORT);
});

afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.reconnectWindowSec = RECONNECT_WINDOW_SEC;
  MatchRoom.botDelayMs = BOT_DELAY_MS;
  MatchRoom.resultsWindowMs = RESULTS_WINDOW_MS;
  MatchRoom.leaguePollMs = LEAGUE_POLL_MS;
  MatchRoom.leaguePoints = null;
  await server.gracefullyShutdown(false);
});

interface Player {
  readonly token: string;
  readonly room: Room;
  readonly inbox: Msg[];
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
  return { token, room, inbox };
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

function act(p: Player, seat: number, action: unknown): void {
  p.room.send('action', { clientActionId: randomUUID(), seatId: seat, action });
}

it('the seat a bot played hears why; the seat with XP does not; again on return', async () => {
  const [ta, tb] = [await guest(), await guest()];
  const a = track(
    ta,
    await client(ta).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 2 }),
  );
  const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
  const b = track(
    tb,
    await client(tb).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
  );
  await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'both in');
  a.room.send('host', { type: 'start' });
  const seats: number[] = [];
  for (const p of [a, b]) {
    const seat = (await until(() => last(p, 'welcome'), 'welcome')).seat;
    if (seat === null) throw new Error('no seat');
    seats.push(seat);
    const st = await until(() => last(p, 'state'), 'state');
    act(p, seat, { type: 'PICK_ROLE', role: st.state.rolePick?.offers[seat]?.[0] });
  }
  const [sa, sb] = seats as [number, number];
  answers = [
    [
      { seat: sa, points: null, rewards: { xp: 120, level: null, unlocked: [] } },
      { seat: sb, points: null, rewards: { xp: 0, level: null, unlocked: [] }, byBot: true },
    ],
  ];
  for (let i = 0; i < 200; i++) {
    act(b, sb, { type: 'FORFEIT' });
    await new Promise((r) => setTimeout(r, 20));
    if (last(a, 'state')?.state.status === 'finished') break;
  }
  expect(last(a, 'state')?.state.status).toBe('finished');
  expect(await until(() => last(b, 'xpZero'), 'zero B')).toEqual({ type: 'xpZero', why: 'byBot' });
  expect((await until(() => last(a, 'matchRewards'), 'rewards A')).xp).toBe(120);
  expect(last(a, 'xpZero')).toBeUndefined();
  expect(last(b, 'matchRewards')).toBeUndefined();

  const roomId = b.room.roomId;
  await b.room.leave();
  const back = track(
    tb,
    await client(tb).joinById(roomId, { protocolVersion: PROTOCOL_VERSION, matchId: roomId }),
  );
  expect(await until(() => last(back, 'xpZero'), 'zero again')).toEqual({
    type: 'xpZero',
    why: 'byBot',
  });
  await back.room.leave();
  await a.room.leave();
});
