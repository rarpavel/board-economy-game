/**
 * Network audit r1 H3: a player who closed the tab mid-match (no seat in a new tab, browser or device) asks
 * `GET /api/me/match` with the same session and comes back to the seat by matchId; a seat left on purpose (D243),
 * a stranger and no session get nothing.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { ME_MATCH_PATH } from './profile.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 32_000 + (process.pid % 1000);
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

async function myMatch(token: string | null): Promise<{ status: number; matchId?: string | null }> {
  const res = await fetch(`${ENDPOINT}${ME_MATCH_PATH}`, {
    headers: token === null ? {} : { authorization: `Bearer ${token}` },
  });
  if (res.status !== 200) return { status: res.status };
  return { status: 200, ...((await res.json()) as { matchId: string | null }) };
}

describe('GET /api/me/match (network audit r1 H3)', () => {
  it('names the match whose seat a closed tab left, until the seat is left on purpose', async () => {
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
    // A waiting room is not a match to come back to.
    expect(await myMatch(tokenA)).toEqual({ status: 200, matchId: null });
    a.room.send('host', { type: 'start' });
    const welcomeA = await until(() => last(a, 'welcome'), 'welcome A');
    const matchId = welcomeA.matchId;
    await until(() => last(b, 'welcome'), 'welcome B');

    expect(await myMatch(null)).toEqual({ status: 401 });
    expect(await myMatch(await guest())).toEqual({ status: 200, matchId: null });

    // The tab closes without «Вийти» (not consented): the seat stays the player's.
    void a.room.leave(false);
    // Past the reconnect window (1 s here): the room ran onLeave and the seat is only disconnected.
    await new Promise((r) => setTimeout(r, 1_500));
    expect(await myMatch(tokenA)).toEqual({ status: 200, matchId });

    // A new tab with the same session and no seat token comes back to the same seat.
    const a2 = track(
      await client(tokenA).joinById(matchId, { protocolVersion: PROTOCOL_VERSION, matchId }),
    );
    expect((await until(() => last(a2, 'welcome'), 'welcome A2')).seat).toBe(welcomeA.seat);

    // «Вийти» gives the seat up (D243): nothing to come back to.
    await a2.room.leave(true);
    await until(
      async () => ((await myMatch(tokenA)).matchId === null ? true : undefined),
      'no match after leaving',
    );
    expect(await myMatch(tokenB)).toEqual({ status: 200, matchId });
    void b.room.leave();
  });
});
