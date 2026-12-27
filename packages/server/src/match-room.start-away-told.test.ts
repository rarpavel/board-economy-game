/**
 * Scenario audit r5 g1 C-1 (З366): a member away from the waiting room when the match starts keeps its seat. A
 * substitute bot plays it, and the member comes back to that seat with its seat token, as after a drop in the match.
 * Over a real Colyseus server.
 */
import { type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOBBY_RECONNECT_WINDOW_SEC, MatchRoom, RECONNECT_WINDOW_SEC } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

type Msg = ServerMessage;
const PORT = 11_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const TYPES = [
  'joined',
  'lobby',
  'welcome',
  'state',
  'presence',
  'timers',
  'events',
  'accepted',
  'rejected',
];

let server: Server;
beforeAll(async () => {
  // The match window stays shorter than the waiting-room hold, as in production (20 s and 10 min).
  MatchRoom.reconnectWindowSec = 0.3;
  MatchRoom.lobbyReconnectWindowSec = 1.5;
  server = createGameServer();
  await server.listen(PORT);
});
afterAll(async () => {
  MatchRoom.reconnectWindowSec = RECONNECT_WINDOW_SEC;
  MatchRoom.lobbyReconnectWindowSec = LOBBY_RECONNECT_WINDOW_SEC;
  await server.gracefullyShutdown(false);
});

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

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function create(seats: number): Promise<Player> {
  return track(
    await new Client(ENDPOINT).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats }),
  );
}

async function joinCode(code: string): Promise<Player> {
  return track(
    await new Client(ENDPOINT).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
  );
}

async function rejoin(roomId: string, seatToken: string): Promise<Player> {
  return track(
    await new Client(ENDPOINT).joinById(roomId, {
      protocolVersion: PROTOCOL_VERSION,
      matchId: roomId,
      seatToken,
    }),
  );
}

describe('a seat away at the start is kept for its member (scenario audit r5 g1 C-1)', () => {
  it('the away member starts as dropped and comes back to its own seat', async () => {
    const a = await create(4);
    const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
    const b = await joinCode(code);
    await until(() => (last(a, 'lobby')?.members.length === 2 ? true : undefined), 'lobby of 2');
    const bToken = (await until(() => last(b, 'joined'), 'joined B')).seatToken;
    const roomId = a.room.roomId;
    await b.room.leave(false);
    // Past the match window (0.3 s): B is away, inside the waiting-room hold (1.5 s).
    await sleep(600);
    a.room.send('host', { type: 'start' });
    const welcome = await until(() => last(a, 'welcome'), 'welcome');
    const presence = await until(() => last(a, 'presence'), 'presence');
    // A and B are people, the two free seats are bots; B is not connected.
    expect(presence.seats.filter((s) => s.control === 'bot')).toHaveLength(2);
    const away = presence.seats.find((s) => s.seat !== welcome.seat && s.control !== 'bot');
    expect(away?.connected).toBe(false);

    const back = await rejoin(roomId, bToken);
    const bWelcome = await until(() => last(back, 'welcome'), 'welcome B');
    expect(bWelcome.seat).toBe(away?.seat);
    await until(
      () =>
        last(a, 'presence')?.seats.find((s) => s.seat === away?.seat)?.connected === true
          ? true
          : undefined,
      'B connected',
    );
    // A token that never held a seat here still reads as no seat.
    const stranger = await rejoin(roomId, 'x'.repeat(43)).then(
      () => null,
      (e: unknown) => e as { code?: unknown },
    );
    expect(stranger?.code).toBe(403);
    for (const p of [a, back]) await p.room.leave();
  });
});
