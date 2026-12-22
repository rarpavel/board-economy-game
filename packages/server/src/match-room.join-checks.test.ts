/**
 * Matchmaking checks before a seat is reserved: requests the client never makes are refused by http-guard, and a join
 * by match id that onJoin would refuse is refused in onAuth, so it holds no place in the room. The members' own paths
 * (code join, rejoin by session or seat token, spectator) keep working however many refused requests came first.
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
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
}

function track(room: Room): Player {
  const inbox: Msg[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  return { room, inbox };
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

/** A raw matchmaking request, as any HTTP client can send it; resolves to the HTTP status. */
async function matchmake(
  method: string,
  room: string,
  body: unknown,
  token: string | null = null,
): Promise<number> {
  const res = await fetch(`${ENDPOINT}/matchmake/${method}/${room}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
    },
    body: JSON.stringify(body),
  });
  await res.body?.cancel();
  return res.status;
}

/** Seat reservations the room holds now and whether Colyseus locked it. */
async function places(roomId: string): Promise<{ reserved: number; locked: boolean }> {
  const room = matchMaker.getLocalRoomById(roomId) as unknown as {
    _reservedSeats: Record<string, unknown>;
  };
  const listing = (await matchMaker.query({ roomId }))[0];
  return { reserved: Object.keys(room._reservedSeats).length, locked: listing?.locked === true };
}

async function refusal(p: Promise<unknown>): Promise<number | 'joined'> {
  try {
    await p;
    return 'joined';
  } catch (e) {
    return (e as { code: number }).code;
  }
}

/** A waiting room with its host, and a started match of two people. */
async function waitingRoom(): Promise<{ host: Player; code: string; roomId: string }> {
  const host = track(
    await client(await guest()).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 4 }),
  );
  const lobby = await until(() => last(host, 'lobby'), 'lobby');
  return { host, code: lobby.code, roomId: host.room.roomId };
}

async function runningMatch(): Promise<{
  a: Player;
  b: Player;
  tokenA: string;
  seatTokenB: string;
  matchId: string;
}> {
  const tokenA = await guest();
  const a = track(
    await client(tokenA).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 4 }),
  );
  const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
  const b = track(
    await client(await guest()).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
  );
  await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'two members');
  const seatTokenB = (await until(() => last(b, 'joined'), 'joined B')).seatToken;
  a.room.send('host', { type: 'start' });
  const matchId = (await until(() => last(a, 'welcome'), 'welcome')).matchId;
  return { a, b, tokenA, seatTokenB, matchId };
}

describe('matchmaking checks before a seat is reserved', () => {
  it('a join without a room code and joinOrCreate are refused with 400, with or without a session', async () => {
    const { host, code, roomId } = await waitingRoom();
    const token = await guest();
    for (const t of [null, token]) {
      expect(await matchmake('join', MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION }, t)).toBe(
        400,
      );
      expect(
        await matchmake(
          'join',
          MATCH_ROOM,
          { protocolVersion: PROTOCOL_VERSION, matchId: roomId, seatToken: 'x' },
          t,
        ),
      ).toBe(400);
      expect(
        await matchmake(
          'joinOrCreate',
          MATCH_ROOM,
          { protocolVersion: PROTOCOL_VERSION, seats: 2 },
          t,
        ),
      ).toBe(400);
    }
    expect(await places(roomId)).toEqual({ reserved: 0, locked: false });
    // The friend with the code still gets in.
    const friend = track(
      await client(await guest()).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    expect((await until(() => last(friend, 'joined'), 'joined')).slot).toBe(1);
    for (const p of [host, friend]) void p.room.leave();
  });

  it('joinById must name the match of its path; unknown options are 400', async () => {
    const { a, b, matchId } = await runningMatch();
    const other = '00000000-0000-4000-8000-000000000000';
    expect(
      await matchmake('joinById', matchId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId: other,
        seatToken: 'x',
      }),
    ).toBe(400);
    expect(
      await matchmake('joinById', matchId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId: other,
        spectate: true,
      }),
    ).toBe(400);
    expect(
      await matchmake('joinById', matchId, { protocolVersion: PROTOCOL_VERSION }, await guest()),
    ).toBe(400);
    expect(await places(matchId)).toEqual({ reserved: 0, locked: false });
    for (const p of [a, b]) void p.room.leave();
  });

  it('a seat-token rejoin with a token of no seat is 403 before any reservation; the members still come back', async () => {
    const { a, b, tokenA, seatTokenB, matchId } = await runningMatch();
    for (let i = 0; i < 40; i++) {
      const status = await matchmake('joinById', matchId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId,
        seatToken: `not-a-seat-${i}`,
      });
      expect(status).toBe(403);
    }
    // A signed-in user with no seat here: 403 as well, before a reservation.
    const stranger = await guest();
    for (let i = 0; i < 5; i++) {
      expect(
        await matchmake(
          'joinById',
          matchId,
          { protocolVersion: PROTOCOL_VERSION, matchId },
          stranger,
        ),
      ).toBe(403);
    }
    // An invite join where no invite can be used (no invites here): 403 as well.
    for (let i = 0; i < 5; i++) {
      expect(
        await matchmake(
          'joinById',
          matchId,
          { protocolVersion: PROTOCOL_VERSION, matchId, invite: 'AAAAAAAAAA' },
          stranger,
        ),
      ).toBe(403);
    }
    expect(await places(matchId)).toEqual({ reserved: 0, locked: false });

    // The member by session, the member by seat token alone, and a spectator all get in.
    const a2 = track(
      await client(tokenA).joinById(matchId, { protocolVersion: PROTOCOL_VERSION, matchId }),
    );
    expect((await until(() => last(a2, 'welcome'), 'welcome A2')).seat).not.toBeNull();
    const b2 = track(
      await client(null).joinById(matchId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId,
        seatToken: seatTokenB,
      }),
    );
    expect((await until(() => last(b2, 'welcome'), 'welcome B2')).seat).not.toBeNull();
    const spectator = track(
      await client(null).joinById(matchId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId,
        spectate: true,
      }),
    );
    expect((await until(() => last(spectator, 'welcome'), 'spectator')).seat).toBeNull();
    for (const p of [a, b, a2, b2, spectator]) void p.room.leave();
  });

  it('another protocol version is still told apart (426) on a join by match id', async () => {
    const { a, b, seatTokenB, matchId } = await runningMatch();
    expect(
      await refusal(
        client(null).joinById(matchId, {
          protocolVersion: PROTOCOL_VERSION + 1,
          matchId,
          seatToken: seatTokenB,
        }),
      ),
    ).toBe(426);
    for (const p of [a, b]) void p.room.leave();
  });

  it('a spectator join to a waiting room is 404 before any reservation', async () => {
    const { host, roomId } = await waitingRoom();
    expect(
      await matchmake('joinById', roomId, {
        protocolVersion: PROTOCOL_VERSION,
        matchId: roomId,
        spectate: true,
      }),
    ).toBe(404);
    expect(await places(roomId)).toEqual({ reserved: 0, locked: false });
    void host.room.leave();
  });
});
