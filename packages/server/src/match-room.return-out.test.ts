/**
 * Scenario audit r4 group 2 M-2: a player out of the game (here surrendered, as a bankrupt seat is) who closed the
 * tab is named by `GET /api/me/match` and comes back to watch from the same seat; after «На головну» nothing.
 * Helpers as in match-room.return.test.ts.
 */
import { randomUUID } from 'node:crypto';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { ME_MATCH_PATH } from './profile.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 9_000 + (process.pid % 1000);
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

/** A started match of three guests (one more than the leaver, so it goes on); every human has picked a role. */
async function started(): Promise<{
  tokens: string[];
  players: Player[];
  seats: number[];
  matchId: string;
}> {
  const tokens = [await guest(), await guest(), await guest()];
  const [t0, ...rest] = tokens as [string, ...string[]];
  const host = track(
    await client(t0).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 }),
  );
  const code = (await until(() => last(host, 'lobby'), 'lobby')).code;
  const players = [host];
  for (const t of rest) {
    players.push(
      track(await client(t).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code })),
    );
  }
  await until(() => (last(host, 'lobby')?.members.length === 3 ? true : undefined), 'everyone in');
  host.room.send('host', { type: 'start' });
  const seats: number[] = [];
  for (const p of players) {
    const seat = (await until(() => last(p, 'welcome'), 'welcome')).seat;
    if (seat === null) throw new Error('no seat');
    seats.push(seat);
    const st = await until(() => last(p, 'state'), 'state');
    const role = st.state.rolePick?.offers[seat]?.[0];
    p.room.send('action', {
      clientActionId: randomUUID(),
      seatId: seat,
      action: { type: 'PICK_ROLE', role },
    });
  }
  await until(
    () => (players.every((p) => last(p, 'state')?.state.status === 'playing') ? true : undefined),
    'playing',
  );
  return { tokens, players, seats, matchId: host.room.roomId };
}

async function surrender(p: Player, seat: number): Promise<void> {
  for (let i = 0; i < 200; i++) {
    p.room.send('action', {
      clientActionId: randomUUID(),
      seatId: seat,
      action: { type: 'FORFEIT' },
    });
    await new Promise((r) => setTimeout(r, 20));
    if (last(p, 'state')?.state.seats.find((s) => s.seat === seat)?.status !== 'active') return;
  }
  throw new Error('surrender never accepted');
}

describe('out of the game, tab closed (scenario audit r4 group 2 M-2)', () => {
  it('the hub names the match and the same seat watches again; after «На головну» nothing', async () => {
    const { tokens, players, seats, matchId } = await started();
    const tokenB = tokens[1] as string;
    const b = players[1] as Player;
    const seatB = seats[1] as number;
    await surrender(b, seatB);
    void b.room.leave(false);
    await new Promise((r) => setTimeout(r, 1_500));
    expect(await myMatch(tokenB)).toEqual({ status: 200, matchId });

    const b2 = track(
      await client(tokenB).joinById(matchId, { protocolVersion: PROTOCOL_VERSION, matchId }),
    );
    expect((await until(() => last(b2, 'welcome'), 'welcome B2')).seat).toBe(seatB);
    const st = await until(() => last(b2, 'state'), 'state B2');
    expect(st.state.seats.find((s) => s.seat === seatB)?.status).not.toBe('active');
    // Back only to watch: an action from that seat is refused, as before the tab closed.
    const id = randomUUID();
    b2.room.send('action', { clientActionId: id, seatId: seatB, action: { type: 'ROLL' } });
    const refused = await until(
      () => b2.inbox.find((m) => m.type === 'rejected' && m.clientActionId === id),
      'ROLL refused',
    );
    expect(refused.type).toBe('rejected');

    // «На головну» from the watching seat: not offered again.
    await b2.room.leave(true);
    await until(
      async () => ((await myMatch(tokenB)).matchId === null ? true : undefined),
      'no match after going home',
    );
    for (const p of [players[0], players[2]]) void p?.room.leave();
  });

  it('a match still in play is named before one only to watch', async () => {
    const first = await started();
    const tokenB = first.tokens[1] as string;
    const b = first.players[1] as Player;
    await surrender(b, first.seats[1] as number);
    void b.room.leave(false);
    await new Promise((r) => setTimeout(r, 1_500));
    expect(await myMatch(tokenB)).toEqual({ status: 200, matchId: first.matchId });

    // B starts another match with a friend: that one is theirs to come back to, not the one they watch.
    const own = track(
      await client(tokenB).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 2 }),
    );
    const code = (await until(() => last(own, 'lobby'), 'lobby')).code;
    const friend = track(
      await client(await guest()).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    await until(() => (last(own, 'lobby')?.members.length === 2 ? true : undefined), 'two in');
    own.room.send('host', { type: 'start' });
    await until(() => last(own, 'welcome'), 'welcome');
    void own.room.leave(false);
    await new Promise((r) => setTimeout(r, 1_500));
    expect(await myMatch(tokenB)).toEqual({ status: 200, matchId: own.room.roomId });
    for (const p of [first.players[0], first.players[2], friend]) void p?.room.leave();
  });
});
