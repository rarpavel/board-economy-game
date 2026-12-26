/**
 * Scenario audit r2 group 2 H-2 (spec §25 З150): a player who leaves with «Вийти» (D243) is told apart from a drop.
 * The others get `leftSeats` with the seat, and the substitute takes it at once, not after the 30 s of a drop.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 9_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = ['joined', 'lobby', 'welcome', 'state', 'timers', 'events', 'presence', 'leftSeats'];

let server: Server;
let auth: GameAuth;

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
    rateLimit: false,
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
  await matchMaker.disconnectAll?.();
});

async function guest(): Promise<string> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  return ((await res.json()) as { token: string }).token;
}

interface Player {
  readonly room: Room;
  readonly inbox: Msg[];
}

function track(room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  return { room, inbox };
}

function client(token: string): Client {
  const c = new Client(ENDPOINT);
  c.auth.token = token;
  return c;
}

async function until<T>(
  get: () => T | undefined | Promise<T | undefined>,
  what: string,
): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const v = await get();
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

describe('«Вийти» is not a dropped connection (scenario audit r2 group 2 H-2)', () => {
  it('names the seat in leftSeats and the substitute plays it at once', async () => {
    const tokenA = await guest();
    const tokenB = await guest();
    const a = track(
      await client(tokenA).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 }),
    );
    const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
    const b = track(
      await client(tokenB).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'two members');
    a.room.send('host', { type: 'start' });
    const seatA = (await until(() => last(a, 'welcome'), 'welcome A')).seat;
    if (seatA === null) throw new Error('A has no seat');
    await until(() => last(b, 'welcome'), 'welcome B');
    expect((await until(() => last(b, 'leftSeats'), 'leftSeats on join')).seats).toEqual([]);

    const left = Date.now();
    await a.room.leave(true);
    const named = await until(
      () => (last(b, 'leftSeats')?.seats.includes(seatA) === true ? true : undefined),
      'leftSeats names A',
    );
    expect(named).toBe(true);
    const taken = await until(
      () =>
        last(b, 'presence')?.seats.find((x) => x.seat === seatA)?.control === 'substitute'
          ? true
          : undefined,
      'substitute plays A',
    );
    expect(taken).toBe(true);
    // Not the 30 s of a drop (SUBSTITUTE_AFTER_MS).
    expect(Date.now() - left).toBeLessThan(3_000);
    // `leftSeats` comes before the presence that shows the substitute.
    const iLeft = b.inbox.findIndex((m) => m.type === 'leftSeats' && m.seats.includes(seatA));
    const iTaken = b.inbox.findIndex(
      (m) =>
        m.type === 'presence' && m.seats.find((x) => x.seat === seatA)?.control === 'substitute',
    );
    expect(iLeft).toBeGreaterThanOrEqual(0);
    expect(iLeft).toBeLessThan(iTaken);
    void b.room.leave();
  });
});
