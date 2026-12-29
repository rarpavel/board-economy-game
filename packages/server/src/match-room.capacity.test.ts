/** З880: a server that holds as many matches as it can refuses new rooms, and nothing else. */
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createAuth } from './auth/auth.ts';
import { capacityFromEnv, MATCH_CAPACITY } from './capacity.ts';
import { MatchRoom } from './match-room.ts';
import { metrics } from './metrics.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 9_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
const CREATE = { protocolVersion: PROTOCOL_VERSION, seats: 4 };
const TYPES = ['joined', 'lobby', 'welcome', 'state', 'timers', 'events', 'accepted', 'rejected'];

let server: Server;
let firstGames = 0;

beforeAll(async () => {
  const auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  MatchRoom.firstGame = {
    claim: () => {
      firstGames += 1;
      return Promise.resolve(true);
    },
  } as unknown as NonNullable<typeof MatchRoom.firstGame>;
  server = createGameServer({ auth });
  await server.listen(PORT);
});
afterEach(() => {
  MatchRoom.capacity = null;
});
afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.firstGame = null;
  await server.gracefullyShutdown(false);
  await matchMaker.disconnectAll?.();
});

interface Player {
  readonly client: Client;
  readonly room: Room;
  readonly inbox: ServerMessage[];
}

async function guest(): Promise<Client> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  const c = new Client(ENDPOINT);
  c.auth.token = ((await res.json()) as { token: string }).token;
  return c;
}

function track(client: Client, room: Room): Player {
  const inbox: ServerMessage[] = [];
  for (const t of TYPES) room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  room.reconnection.enabled = false;
  return { client, room, inbox };
}

async function seen<T extends ServerMessage['type']>(
  p: Player,
  type: T,
): Promise<Extract<ServerMessage, { type: T }>> {
  return expect
    .poll(() => p.inbox.find((m) => m.type === type), { timeout: 5000 })
    .toBeDefined()
    .then(() => p.inbox.find((m) => m.type === type) as Extract<ServerMessage, { type: T }>);
}

const full = { code: 503, message: 'server full' };

describe('a full server (З880)', () => {
  it('refuses a new room; the match in play, its players and waiting rooms go on', async () => {
    MatchRoom.capacity = 1;
    const hostClient = await guest();
    const host = track(hostClient, await hostClient.create(MATCH_ROOM, CREATE));
    const waiting = await guest();
    // A waiting room is not a match in play: the second one is still made.
    const other = track(waiting, await waiting.create(MATCH_ROOM, CREATE));
    const { code } = await seen(other, 'lobby');
    const { seatToken } = await seen(host, 'joined');
    host.room.send('host', { type: 'start' });
    const { matchId } = await seen(host, 'welcome');

    const refused = metrics.matchesRefused.value;
    const late = await guest();
    await expect(late.create(MATCH_ROOM, CREATE)).rejects.toMatchObject(full);
    // Refused before the one «Перша гра» of the account is used up.
    await expect(
      late.create(MATCH_ROOM, { ...CREATE, seats: 4, preset: 'firstGame' }),
    ).rejects.toMatchObject(full);
    expect(firstGames).toBe(0);
    expect(metrics.matchesRefused.value).toBe(refused + 2);

    // The friend's code still works, and so does coming back to the match.
    const friend = track(
      late,
      await late.join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code }),
    );
    await seen(friend, 'joined');
    await host.room.leave(false);
    const back = track(
      hostClient,
      await hostClient.joinById(matchId, { protocolVersion: PROTOCOL_VERSION, matchId, seatToken }),
    );
    await seen(back, 'welcome');

    // Without a limit (the load test, local runs) a new room is made as before.
    MatchRoom.capacity = null;
    const free = await late.create(MATCH_ROOM, CREATE);
    for (const r of [free, friend.room, other.room, back.room]) void r.leave();
  });

  it('is on only where the environment says so', () => {
    expect(capacityFromEnv({})).toBeNull();
    expect(capacityFromEnv({ CAPACITY_LIMIT: 'on' })).toBe(MATCH_CAPACITY);
  });
});
