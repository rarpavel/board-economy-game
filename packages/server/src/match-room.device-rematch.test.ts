/**
 * #111 decision 5: each seat's device hash is written at the start, also in a rematch room, which starts before its
 * members join it (the seats keep the devices they had in the finished match).
 */
import { randomUUID } from 'node:crypto';
import type { Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import type { SeatRow } from './db/matches-repo.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { StorageHealth, type MatchStore } from './persistence.ts';
import { REMATCH_WINDOW_MS, RESULTS_WINDOW_MS } from './rematch.ts';
import { BOT_DELAY_MS } from './room-bots.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 22_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = ['joined', 'lobby', 'welcome', 'state', 'timers', 'events', 'presence', 'notice'];
const MORE = ['accepted', 'rejected', 'rematch', 'rematchRoom', 'playOnOffer', 'players', 'league'];

class FakeStore implements MatchStore {
  readonly machineId = 'm-test';
  readonly seats = new Map<string, readonly SeatRow[]>();
  createWaiting = (): Promise<void> => Promise.resolve();
  start: MatchStore['start'] = (id, seats) => {
    this.seats.set(id, seats);
    return Promise.resolve();
  };
  append: MatchStore['append'] = () => Promise.resolve({ ok: true });
  finish = (): Promise<void> => Promise.resolve();
  ping = (): Promise<void> => Promise.resolve();
  abandon = (): Promise<void> => Promise.resolve();
}

let server: Server;
let auth: GameAuth;
const store = new FakeStore();
const onAuth = MatchRoom.onAuth.bind(MatchRoom);
/** Device of each session token (the tests run on loopback, which has none). */
const deviceOf = new Map<string, string>();

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  MatchRoom.persistence = { store, health: new StorageHealth() };
  MatchRoom.reconnectWindowSec = 1;
  MatchRoom.botDelayMs = 10;
  MatchRoom.resultsWindowMs = 5_000;
  MatchRoom.rematchWindowMs = 3_000;
  MatchRoom.onAuth = async (token, options, context) => {
    const user = await onAuth(token, options, context);
    const device = token === undefined ? undefined : deviceOf.get(token);
    return user === true || device === undefined ? user : { ...user, deviceHash: device };
  };
  server = createGameServer({ auth });
  await server.listen(PORT);
});

afterAll(async () => {
  MatchRoom.onAuth = onAuth;
  MatchRoom.auth = null;
  MatchRoom.persistence = null;
  MatchRoom.reconnectWindowSec = RECONNECT_WINDOW_SEC;
  MatchRoom.botDelayMs = BOT_DELAY_MS;
  MatchRoom.resultsWindowMs = RESULTS_WINDOW_MS;
  MatchRoom.rematchWindowMs = REMATCH_WINDOW_MS;
  await server.gracefullyShutdown(false);
});

interface Player {
  readonly room: Room;
  readonly inbox: Msg[];
}

async function guest(device: string): Promise<string> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  const token = ((await res.json()) as { token: string }).token;
  deviceOf.set(token, device);
  return token;
}

function client(token: string): Client {
  const c = new Client(ENDPOINT);
  c.auth.token = token;
  return c;
}

function track(room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of [...TYPES, ...MORE])
    room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  return { room, inbox };
}

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 500; i++) {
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

const act = (p: Player, seat: number, action: unknown): void =>
  p.room.send('action', { clientActionId: randomUUID(), seatId: seat, action });

const devicesOf = (matchId: string): Map<number, string | null | undefined> =>
  new Map((store.seats.get(matchId) ?? []).map((s) => [s.seat, s.deviceHash]));

it('the start writes each seat’s device; the rematch room keeps them', async () => {
  const [ta, tb] = [await guest('dev-a'), await guest('dev-b')];
  const a = track(
    await client(ta).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 2 }),
  );
  const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
  const b = track(await client(tb).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }));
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
  const first = devicesOf(a.room.roomId);
  expect([first.get(sa), first.get(sb)]).toEqual(['dev-a', 'dev-b']);

  for (let i = 0; i < 200 && last(a, 'state')?.state.status !== 'finished'; i++) {
    act(b, sb, { type: 'FORFEIT' });
    await new Promise((r) => setTimeout(r, 20));
  }
  a.room.send('rematch', { type: 'rematch' });
  await until(() => last(b, 'rematch'), 'vote');
  b.room.send('rematch', { type: 'rematch' });
  const roomId = (await until(() => last(a, 'rematchRoom'), 'rematch room')).roomId;
  const again = await until(
    () => (store.seats.has(roomId) ? devicesOf(roomId) : undefined),
    'start',
  );
  expect([...again.values()].filter((d) => d !== null).sort()).toEqual(['dev-a', 'dev-b']);
  await a.room.leave();
  await b.room.leave();
});
