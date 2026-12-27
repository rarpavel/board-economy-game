/**
 * Code security audit r4 L4 (spec §25 З380, D640): a member who signed out does not come back to the seat with the
 * old token while the DB cannot check sessions (the sign-out also drops the room's memory of the session).
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { forgetUserSessions, MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 12_000 + (process.pid % 1000);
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
    forgetUser: forgetUserSessions,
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

describe('sign-out and storage down (D640)', () => {
  it('a member who signed out gets 503 with the old token, not the seat', async () => {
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
    const matchId = (await until(() => last(a, 'welcome'), 'welcome A')).matchId;
    await until(() => last(b, 'welcome'), 'welcome B');

    void a.room.leave(false);
    await new Promise((r) => setTimeout(r, 1_500));
    const out = await fetch(`${ENDPOINT}/api/auth/sign-out`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenA}`, 'content-type': 'application/json' },
      body: '{}',
    });
    expect(out.status).toBe(200);

    const getSession = auth.api.getSession;
    (auth.api as { getSession: unknown }).getSession = () => Promise.reject(new Error('db down'));
    try {
      await expect(
        client(tokenA).joinById(matchId, { protocolVersion: PROTOCOL_VERSION, matchId }),
      ).rejects.toMatchObject({ code: 503 });
      // The member who stayed signed in still comes back (M4).
      void b.room.leave(false);
      await new Promise((r) => setTimeout(r, 1_500));
      const b2 = track(
        await client(tokenB).joinById(matchId, { protocolVersion: PROTOCOL_VERSION, matchId }),
      );
      await until(() => last(b2, 'welcome'), 'welcome B2');
      void b2.room.leave();
    } finally {
      (auth.api as { getSession: unknown }).getSession = getSession;
    }
  }, 30_000);
});
