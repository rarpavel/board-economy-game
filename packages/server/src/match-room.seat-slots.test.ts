/**
 * Scenario audit r2 group 5 H-1 (spec §25 З109) on a real server with guest sessions: `seatSlots` gives each member
 * with a seat the waiting-room slot of every human seat, so «Гравець N» of a 13–17 player keeps the room's number.
 */
import { createServer } from 'node:net';
import { type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
let ENDPOINT = '';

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
const TYPES = ['joined', 'lobby', 'welcome', 'state', 'timers', 'events', 'presence', 'notice'];

let server: Server;
let auth: GameAuth;
beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  server = createGameServer({ auth });
  const port = await freePort();
  ENDPOINT = `http://127.0.0.1:${port}`;
  await server.listen(port);
});
afterAll(async () => {
  MatchRoom.auth = null;
  await server.gracefullyShutdown(false);
});

interface Player {
  readonly room: Room;
  readonly inbox: Msg[];
}

async function guest(body: object = {}): Promise<{ token: string; id: string; nick: string }> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as { token: string; user: { id: string; nick: string } };
  return { token: json.token, id: json.user.id, nick: json.user.nick };
}

function client(token: string | null): Client {
  const c = new Client(ENDPOINT);
  if (token !== null) c.auth.token = token;
  return c;
}

function track(room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of [...TYPES, 'players', 'seatSlots'])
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

describe('seatSlots (scenario audit r2 group 5 H-1)', () => {
  it('each member learns the waiting-room slot of every human seat', async () => {
    const adult = await guest();
    const teens = [
      await guest({ minorUntil: `${new Date().getUTCFullYear() + 3}-07-01` }),
      await guest({ minorUntil: `${new Date().getUTCFullYear() + 2}-07-01` }),
    ];
    const host = track(
      await client(adult.token).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 4 }),
    );
    const code = (await until(() => last(host, 'lobby'), 'lobby')).code;
    const people = [host];
    for (const teen of teens) {
      const p = track(
        await client(teen.token).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
      );
      people.push(p);
      await until(
        () => (last(host, 'lobby')?.members.length === people.length ? true : undefined),
        'joined',
      );
    }
    // Lobby slot of each person, as the room showed them.
    // Each reads its own lobby once it has one: the host seeing everyone does not mean the last joiner got its own.
    const slotOf: (number | null)[] = [];
    for (const p of people) slotOf.push((await until(() => last(p, 'lobby'), 'own lobby')).you);
    host.room.send('host', { type: 'start' });
    const seatOf: (number | null)[] = [];
    for (const p of people) seatOf.push((await until(() => last(p, 'welcome'), 'welcome')).seat);
    const expected = people
      .map((_, i) => ({ seat: seatOf[i] ?? -1, slot: slotOf[i] ?? -1 }))
      .sort((x, y) => x.seat - y.seat);
    for (const p of people) {
      const msg = await until(() => last(p, 'seatSlots'), 'seatSlots');
      expect([...msg.seats].sort((x, y) => x.seat - y.seat)).toEqual(expected);
    }
    for (const p of people) await p.room.leave();
  }, 20_000);
});
