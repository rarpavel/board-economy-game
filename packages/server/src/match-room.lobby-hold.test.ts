/**
 * Scenario audit r1 C-1, H-2: a member who drops before the start keeps its waiting-room seat for longer than the
 * match window. A host alone in the room comes back into the same room with the same code; a host with guests
 * comes back still the host. Over a real Colyseus server.
 */
import { matchMaker, type Server } from '@colyseus/core';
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

describe('waiting room holds a dropped seat (scenario audit r1 C-1, H-2)', () => {
  it('a host alone drops past the match window: the room and its code wait, the host comes back', async () => {
    const a = await create(4);
    const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
    const token = (await until(() => last(a, 'joined'), 'joined')).seatToken;
    const roomId = a.room.roomId;
    await a.room.leave(false);
    // Past the match window (0.3 s), inside the waiting-room hold (1.5 s).
    await sleep(700);
    expect(matchMaker.getLocalRoomById(roomId)).toBeDefined();
    const back = await rejoin(roomId, token);
    const lobby = await until(() => last(back, 'lobby'), 'lobby after rejoin');
    expect(lobby.code).toBe(code);
    expect(lobby.host).toBe(0);
    expect(lobby.members.map((m) => [m.slot, m.connected])).toEqual([[0, true]]);
    // The code still lets a friend in.
    const b = await joinCode(code);
    expect((await until(() => last(b, 'joined'), 'joined B')).slot).toBe(1);
    for (const p of [back, b]) await p.room.leave();
  });

  it('a host with a guest drops: the guest hosts meanwhile, the host comes back and hosts again', async () => {
    const a = await create(4);
    const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
    const token = (await until(() => last(a, 'joined'), 'joined')).seatToken;
    const b = await joinCode(code);
    await until(() => (last(b, 'lobby')?.members.length === 2 ? true : undefined), 'lobby of 2');
    await a.room.leave(false);
    await until(
      () =>
        last(b, 'lobby')?.members.find((m) => m.slot === 0)?.connected === false ? true : undefined,
      'host shown offline',
    );
    // Past the match window the guest may start or kick; the host's seat is still held.
    const held = await until(
      () => (last(b, 'lobby')?.host === 1 ? last(b, 'lobby') : undefined),
      'guest hosts',
    );
    expect(held.members.map((m) => m.slot)).toEqual([0, 1]);
    const back = await rejoin(a.room.roomId, token);
    await until(
      () => (last(b, 'lobby')?.members.every((m) => m.connected) === true ? true : undefined),
      'host back online',
    );
    expect(last(b, 'lobby')?.host).toBe(0);
    for (const p of [back, b]) await p.room.leave();
  });

  it('after the hold the seat goes: the next member is host, an empty room closes', async () => {
    const a = await create(4);
    const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
    const b = await joinCode(code);
    await until(() => (last(b, 'lobby')?.members.length === 2 ? true : undefined), 'lobby of 2');
    await a.room.leave(false);
    await sleep(1900);
    const lobby = last(b, 'lobby');
    expect(lobby?.members.map((m) => m.slot)).toEqual([1]);
    expect(lobby?.host).toBe(1);
    const roomId = b.room.roomId;
    await b.room.leave(false);
    await sleep(1900);
    await until(
      () => (matchMaker.getLocalRoomById(roomId) === undefined ? true : undefined),
      'disposed',
    );
  });

  it('a start while a member is away keeps its seat for a substitute (З366); a short drop keeps the seat', async () => {
    const a = await create(4);
    const code = (await until(() => last(a, 'lobby'), 'lobby')).code;
    const b = await joinCode(code);
    const c = await joinCode(code);
    await until(() => (last(a, 'lobby')?.members.length === 3 ? true : undefined), 'lobby of 3');
    const cToken = (await until(() => last(c, 'joined'), 'joined C')).seatToken;
    await b.room.leave(false);
    await c.room.leave(false);
    await sleep(500);
    // C comes back before the start; B stays away.
    const c2 = await rejoin(a.room.roomId, cToken);
    await until(() => last(c2, 'lobby'), 'C back');
    a.room.send('host', { type: 'start' });
    await until(() => last(a, 'welcome'), 'welcome');
    const presence = await until(() => last(a, 'presence'), 'presence');
    // Scenario audit r5 g1 C-1 (З366): B, away at the start, keeps its seat (not connected); one free seat is a bot.
    expect(presence.seats.filter((s) => s.control === 'bot')).toHaveLength(1);
    expect(presence.seats.filter((s) => s.control !== 'bot')).toHaveLength(3);
    expect(presence.seats.filter((s) => s.control !== 'bot' && !s.connected)).toHaveLength(1);
    expect(last(c2, 'welcome')?.seat).not.toBeNull();
    for (const p of [a, c2]) await p.room.leave();
  });

  it('after the start a drop keeps the short match window', async () => {
    const a = await create(2);
    await until(() => last(a, 'lobby'), 'lobby');
    a.room.send('host', { type: 'start' });
    await until(() => last(a, 'welcome'), 'welcome');
    const room = matchMaker.getLocalRoomById(a.room.roomId) as unknown as {
      reconnections: Map<string, unknown>;
    };
    await a.room.leave(false);
    await until(() => (room.reconnections.size === 1 ? true : undefined), 'window open');
    await sleep(600);
    expect(room.reconnections.size).toBe(0);
  });
});
