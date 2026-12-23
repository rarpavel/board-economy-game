/**
 * Network audit r1 M4: while the DB cannot check sessions, a member of a match running in this process still comes
 * back to the seat by match id with a session this process checked before; anyone else still gets 503.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 35_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = ['joined', 'lobby', 'welcome', 'state', 'timers', 'events', 'accepted', 'rejected'];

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

describe('rejoin while storage is down (network audit r1 M4)', () => {
  it('a known member comes back to the seat; an unknown session gets 503', async () => {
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
    const welcomeA = await until(() => last(a, 'welcome'), 'welcome A');
    const matchId = welcomeA.matchId;
    await until(() => last(b, 'welcome'), 'welcome B');
    const stranger = await guest();

    void a.room.leave(false);
    await new Promise((r) => setTimeout(r, 1_500));

    const getSession = auth.api.getSession;
    (auth.api as { getSession: unknown }).getSession = () => Promise.reject(new Error('db down'));
    try {
      const a2 = track(
        await client(tokenA).joinById(matchId, { protocolVersion: PROTOCOL_VERSION, matchId }),
      );
      expect((await until(() => last(a2, 'welcome'), 'welcome A2')).seat).toBe(welcomeA.seat);
      await expect(
        client(stranger).joinById(matchId, { protocolVersion: PROTOCOL_VERSION, matchId }),
      ).rejects.toMatchObject({ code: 503 });
      // A known member asking to watch is not a rejoin: still 503.
      await expect(
        client(tokenB).joinById(matchId, {
          protocolVersion: PROTOCOL_VERSION,
          matchId,
          spectate: true,
        }),
      ).rejects.toMatchObject({ code: 503 });
      void a2.room.leave();
    } finally {
      (auth.api as { getSession: unknown }).getSession = getSession;
    }
    void b.room.leave();
  }, 30_000);
});
