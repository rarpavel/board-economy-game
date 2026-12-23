/**
 * Network audit r2 N10: a member who closed the tab in a waiting room finds it again on the hub
 * (`GET /api/me/match` → the room, `waiting: true`) and comes back to the same seat by its id, the host still the
 * host. A seat in use (connected) and a seat given up with «Вийти» are not offered.
 */
import { createServer } from 'node:net';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { LOBBY_RECONNECT_WINDOW_SEC, MatchRoom } from './match-room.ts';
import { ME_MATCH_PATH } from './profile.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const TYPES = ['joined', 'lobby', 'welcome', 'state', 'timers', 'events', 'accepted', 'rejected'];

/** A port the OS has just given out, so the test needs no fixed range (tech-lead audit r1 M1). */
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

let server: Server;
let auth: GameAuth;
let endpoint = '';

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
    rateLimit: false,
  });
  MatchRoom.auth = auth;
  const port = await freePort();
  endpoint = `http://127.0.0.1:${port}`;
  server = createGameServer({ auth });
  await server.listen(port);
});

afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.lobbyReconnectWindowSec = LOBBY_RECONNECT_WINDOW_SEC;
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
});

async function guest(): Promise<string> {
  const res = await fetch(`${endpoint}/api/auth/sign-in/anonymous`, { method: 'POST' });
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
  const c = new Client(endpoint);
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

async function myMatch(token: string): Promise<unknown> {
  const res = await fetch(`${endpoint}${ME_MATCH_PATH}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  return { status: res.status, ...((await res.json()) as object) };
}

describe('GET /api/me/match for a waiting room (network audit r2 N10)', () => {
  it('names the waiting room a closed tab left, and the seat comes back with the host role', async () => {
    const tokenA = await guest();
    const tokenB = await guest();
    const a = track(
      await client(tokenA).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 }),
    );
    const joinedA = await until(() => last(a, 'joined'), 'joined A');
    const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
    const b = track(
      await client(tokenB).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'two members');

    // A seat in use is not offered: the hub of a second tab would take it from the first.
    expect(await myMatch(tokenA)).toEqual({ status: 200, matchId: null });

    // The host's tab closes without «Вийти»: the room holds the seat for its waiting-room window.
    void a.room.leave(false);
    const roomId = joinedA.matchId;
    await until(
      async () =>
        ((await myMatch(tokenA)) as { matchId?: unknown }).matchId === roomId || undefined,
      'the waiting room on the hub',
    );
    expect(await myMatch(tokenA)).toEqual({ status: 200, matchId: roomId, waiting: true });
    expect(await myMatch(tokenB)).toEqual({ status: 200, matchId: null });
    expect(await myMatch(await guest())).toEqual({ status: 200, matchId: null });

    // A new tab with the same session and no seat token comes back to the same seat, still the host.
    const a2 = track(
      await client(tokenA).joinById(roomId, { protocolVersion: PROTOCOL_VERSION, matchId: roomId }),
    );
    const lobby = await until(() => {
      const l = last(a2, 'lobby');
      return l !== undefined && l.members.length === 2 ? l : undefined;
    }, 'lobby A2');
    expect(lobby.code).toBe(code);
    expect(lobby.host).toBe(joinedA.slot);
    expect(await myMatch(tokenA)).toEqual({ status: 200, matchId: null });

    // «Вийти» gives the seat up: nothing to come back to.
    await a2.room.leave(true);
    await until(() => (last(b, 'lobby')?.members.length === 1 ? true : undefined), 'one member');
    expect(await myMatch(tokenA)).toEqual({ status: 200, matchId: null });
    void b.room.leave();
  });

  it('forgets the waiting room once its window passed', async () => {
    MatchRoom.lobbyReconnectWindowSec = 0.5;
    try {
      const tokenA = await guest();
      const tokenB = await guest();
      const a = track(
        await client(tokenA).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 }),
      );
      const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
      const b = track(
        await client(tokenB).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
      );
      await until(() => (last(b, 'lobby')?.members.length === 2 ? true : undefined), 'two members');
      void a.room.leave(false);
      await until(() => (last(b, 'lobby')?.members.length === 1 ? true : undefined), 'seat freed');
      expect(await myMatch(tokenA)).toEqual({ status: 200, matchId: null });
      void b.room.leave();
    } finally {
      MatchRoom.lobbyReconnectWindowSec = LOBBY_RECONNECT_WINDOW_SEC;
    }
  });
});
