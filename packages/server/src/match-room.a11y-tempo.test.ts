/**
 * D209, D224 (spec 106 decision 6) on a real server: a member says `a11yTempo` for its seat; everyone gets `slow`
 * with that seat, its «Запас» grows by the reserve, saying it again changes nothing, and a member who comes back
 * gets the list again.
 */
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, SEAT_MESSAGE, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 22_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = ['lobby', 'welcome', 'state', 'presence', 'timers', 'slow', 'rejected'];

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
  server = createGameServer({ auth });
  await server.listen(PORT);
});

afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.reconnectWindowSec = RECONNECT_WINDOW_SEC;
  await server.gracefullyShutdown(false);
});

interface Player {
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

function track(room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  return { room, inbox };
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

const zapasOf = (p: Player, seat: number): number | undefined =>
  last(p, 'timers')?.zapas?.find((z) => z.seat === seat)?.msLeft;

it('the seat that asks gets ×2 for the rest of the match and everyone sees the mark', async () => {
  const [ta, tb] = [await guest(), await guest()];
  const a = track(
    await client(ta).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 2 }),
  );
  const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
  const b = track(await client(tb).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }));
  await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'both in');

  // Before the match there is no seat to slow down.
  a.room.send(SEAT_MESSAGE, { type: 'a11yTempo' });
  expect((await until(() => last(a, 'rejected'), 'rejected')).code).toBe('WRONG_PHASE');

  a.room.send('host', { type: 'start' });
  const seatA = (await until(() => last(a, 'welcome'), 'welcome')).seat;
  if (seatA === null) throw new Error('no seat');
  await until(() => last(b, 'presence'), 'presence');
  const before = await until(() => zapasOf(b, seatA), 'zapas');
  const other = zapasOf(b, 1 - seatA);
  expect(last(b, 'slow')).toBeUndefined();

  a.room.send(SEAT_MESSAGE, { type: 'a11yTempo' });
  for (const p of [a, b])
    expect(await until(() => last(p, 'slow'), 'slow')).toEqual({ type: 'slow', seats: [seatA] });
  // The reserve (60 s by default) is added once; the other seat's «Запас» is not touched.
  const after = await until(
    () => ((zapasOf(b, seatA) ?? 0) > before ? zapasOf(b, seatA) : undefined),
    'bigger zapas',
  );
  expect(after - before).toBeGreaterThan(59_000);
  expect(after - before).toBeLessThanOrEqual(60_000);
  expect(zapasOf(b, 1 - seatA)).toBe(other);

  // Sticky: a second ask sends nothing new.
  const count = b.inbox.filter((m) => m.type === 'slow').length;
  a.room.send(SEAT_MESSAGE, { type: 'a11yTempo' });
  await new Promise((r) => setTimeout(r, 200));
  expect(b.inbox.filter((m) => m.type === 'slow').length).toBe(count);

  // A member who comes back gets the list on join.
  const roomId = b.room.roomId;
  await b.room.leave();
  const back = track(
    await client(tb).joinById(roomId, { protocolVersion: PROTOCOL_VERSION, matchId: roomId }),
  );
  expect(await until(() => last(back, 'slow'), 'slow again')).toEqual({
    type: 'slow',
    seats: [seatA],
  });
  await back.room.leave();
  await a.room.leave();
});
