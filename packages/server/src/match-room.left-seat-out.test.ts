/**
 * Scenario audit r2 group 2 M-3 (spec §25 З153), review: a seat that surrendered and then goes home with «Вийти»
 * is not a leaver. It keeps its exit and place (D176), so `leftSeats` never names it. Nor is a seat whose socket
 * only dropped: it keeps its place, and XP follows D176 (≥50 % own turns) as before.
 */
import { randomUUID } from 'node:crypto';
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
const TYPES = [
  'joined',
  'lobby',
  'welcome',
  'state',
  'timers',
  'events',
  'presence',
  'leftSeats',
  'state',
];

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

async function started(): Promise<{ a: Player; b: Player; seatA: number; seatB: number }> {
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
  const seatB = (await until(() => last(b, 'welcome'), 'welcome B')).seat;
  if (seatB === null) throw new Error('B has no seat');
  for (const [p, seat] of [
    [a, seatA],
    [b, seatB],
  ] as const) {
    const role = (await until(() => last(p, 'state'), 'state')).state.rolePick?.offers[seat]?.[0];
    p.room.send('action', {
      clientActionId: randomUUID(),
      seatId: seat,
      action: { type: 'PICK_ROLE', role },
    });
  }
  await until(() => (last(b, 'state')?.state.status === 'playing' ? true : undefined), 'playing');

  return { a, b, seatA, seatB };
}

describe('a surrendered seat that goes home is not a leaver', () => {
  it('leftSeats stays empty after the surrender and the leave', async () => {
    const { a, b, seatA } = await started();
    const statusA = (): string | undefined =>
      last(b, 'state')?.state.seats.find((s) => s.seat === seatA)?.status;
    for (let i = 0; i < 100 && statusA() !== 'surrendered'; i++) {
      a.room.send('action', {
        clientActionId: randomUUID(),
        seatId: seatA,
        action: { type: 'FORFEIT' },
      });
      await new Promise((r) => setTimeout(r, 20));
    }
    expect(statusA()).toBe('surrendered');

    const before = b.inbox.length;
    await a.room.leave(true);
    // The leave shows in presence (A is gone), with its leftSeats sent just before.
    await until(
      () =>
        b.inbox
          .slice(before)
          .some(
            (m) =>
              m.type === 'presence' && m.seats.find((x) => x.seat === seatA)?.connected === false,
          )
          ? true
          : undefined,
      'presence shows A gone',
    );
    const sent = b.inbox.slice(before).filter((m) => m.type === 'leftSeats');
    expect(sent.length).toBeGreaterThan(0);
    for (const m of sent) if (m.type === 'leftSeats') expect(m.seats).not.toContain(seatA);
    void b.room.leave();
  });
});

describe('a dropped connection is not a leaver', () => {
  it('leftSeats never names a seat whose socket only dropped', async () => {
    const { a, b, seatB } = await started();
    const before = a.inbox.length;
    await b.room.leave(false);
    await until(
      () =>
        a.inbox
          .slice(before)
          .some(
            (m) =>
              m.type === 'presence' && m.seats.find((x) => x.seat === seatB)?.connected === false,
          )
          ? true
          : undefined,
      'presence shows B dropped',
    );
    const sent = a.inbox.slice(before).filter((m) => m.type === 'leftSeats');
    for (const m of sent) if (m.type === 'leftSeats') expect(m.seats).not.toContain(seatB);
    const inner = matchMaker.getLocalRoomById(a.room.roomId) as unknown as {
      leftAt: Map<number, number>;
    };
    expect(inner.leftAt.has(seatB)).toBe(false);
    void a.room.leave();
  });
});
