/**
 * Spec #69 §5: taking a seat needs a guest session (the Colyseus auth token); the seat belongs to the user (D87),
 * rejoin by matchId with the same session takes the same seat, another user's session gets 403, spectators need no
 * session, the seat token keeps working as a fallback.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, REPLACED_CLOSE_CODE, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 30_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = ['joined', 'lobby', 'welcome', 'state', 'timers', 'events', 'accepted', 'rejected'];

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
  await matchMaker.disconnectAll?.();
});

async function guest(): Promise<string> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  return ((await res.json()) as { token: string }).token;
}

function client(token: string | null): Client {
  const c = new Client(ENDPOINT);
  if (token !== null) c.auth.token = token;
  return c;
}

interface Player {
  readonly room: Room;
  readonly inbox: Msg[];
  readonly closed: Promise<number>;
}

function track(room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  const closed = new Promise<number>((r) => room.onLeave.once((code: number) => r(code)));
  return { room, inbox, closed };
}

async function until<T>(get: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 300; i++) {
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

const create = async (token: string | null): Promise<Player> =>
  track(await client(token).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 4 }));
const joinCode = async (token: string | null, code: string): Promise<Player> =>
  track(await client(token).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }));
const rejoin = async (token: string | null, matchId: string, seatToken?: string): Promise<Player> =>
  track(
    await client(token).joinById(matchId, {
      protocolVersion: PROTOCOL_VERSION,
      matchId,
      ...(seatToken === undefined ? {} : { seatToken }),
    }),
  );
const code = async (p: Player): Promise<string> =>
  (await until(() => last(p, 'lobby'), 'lobby')).code;

/** The error code a refused join or create fails with. */
async function refusal(p: Promise<unknown>): Promise<number | 'joined'> {
  try {
    await p;
    return 'joined';
  } catch (e) {
    return (e as { code: number }).code;
  }
}

describe('room join with a guest session', () => {
  it('create and join by code need a valid session: 401 without one', async () => {
    expect(await refusal(create(null))).toBe(401);
    expect(await refusal(create('forged-token'))).toBe(401);
    const host = await create(await guest());
    const c = await code(host);
    expect(await refusal(joinCode(null, c))).toBe(401);
    expect(await refusal(joinCode('forged.token', c))).toBe(401);
    expect(await refusal(joinCode(await guest(), c))).toBe('joined');
  });

  it('without storage a guest is not counted as a newcomer: its finished matches are unknown', async () => {
    const host = await create(await guest());
    const lobby = await until(() => last(host, 'lobby'), 'lobby');
    expect(lobby.members).toEqual([{ slot: 0, connected: true, newcomer: false }]);
  });

  it('rejoin by matchId with the same session takes the same seat; another user gets 403', async () => {
    const tokenA = await guest();
    const tokenB = await guest();
    const a = await create(tokenA);
    const b = await joinCode(tokenB, await code(a));
    await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'two members');
    a.room.send('host', { type: 'start' });
    const welcomeA = await until(() => last(a, 'welcome'), 'welcome A');
    const matchId = welcomeA.matchId;

    // Same user, new socket, no seat token: same seat; the old socket is replaced.
    const a2 = await rejoin(tokenA, matchId);
    expect((await until(() => last(a2, 'welcome'), 'welcome A2')).seat).toBe(welcomeA.seat);
    expect(await a.closed).toBe(REPLACED_CLOSE_CODE);

    // A user with no seat in this match, with or without a seat token of someone else's seat.
    const stranger = await guest();
    expect(await refusal(rejoin(stranger, matchId))).toBe(403);
    const seatTokenB = (await until(() => last(b, 'joined'), 'joined B')).seatToken;
    expect(await refusal(rejoin(stranger, matchId, seatTokenB))).toBe(403);
    // No session at all and no seat token: 401.
    expect(await refusal(rejoin(null, matchId))).toBe(401);
    // The seat token alone still works (fallback, D19).
    const b2 = await rejoin(null, matchId, seatTokenB);
    expect((await until(() => last(b2, 'welcome'), 'welcome B2')).seat).not.toBe(welcomeA.seat);
    // Spectators need no session.
    const spectator = track(
      await client(null).joinById(matchId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId,
        spectate: true,
      }),
    );
    expect((await until(() => last(spectator, 'welcome'), 'spectator welcome')).seat).toBeNull();
    for (const p of [a2, b2, spectator]) void p.room.leave();
  });

  it('the same user joining by code twice keeps one seat; the newest socket wins', async () => {
    const host = await create(await guest());
    const c = await code(host);
    const token = await guest();
    const first = await joinCode(token, c);
    const slot = (await until(() => last(first, 'joined'), 'joined')).slot;
    const second = await joinCode(token, c);
    expect((await until(() => last(second, 'joined'), 'joined again')).slot).toBe(slot);
    expect(await first.closed).toBe(REPLACED_CLOSE_CODE);
    const lobby = await until(
      () => (last(host, 'lobby')?.members.length === 2 ? last(host, 'lobby') : undefined),
      'lobby',
    );
    expect(lobby.members.map((m) => m.slot)).toEqual([0, slot]);
  });
});
