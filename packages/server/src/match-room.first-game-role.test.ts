/**
 * D730 through a live room: in «Перша гра» the bots pick last and the room settles the roles at once. The Builder the
 * room picked for the person stands last in the free order, so no bot can take it (the live site gave it to a bot).
 */
import { matchMaker, type Server } from '@colyseus/core';
import { Client } from '@colyseus/sdk';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom } from './match-room.ts';
import type { Match } from './match.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 32_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;
let server: Server;
let auth: GameAuth;

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  MatchRoom.botDelayMs = 1;
  server = createGameServer({ auth });
  await server.listen(PORT);
});
afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.botDelayMs = 2000;
  await server.gracefullyShutdown(false);
});

async function settledFirstGame(): Promise<Match> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  const { token } = (await res.json()) as { token: string };
  const c = new Client(ENDPOINT);
  c.auth.token = token;
  const room = await c.create(MATCH_ROOM, {
    protocolVersion: PROTOCOL_VERSION,
    seats: 4,
    preset: 'firstGame',
  });
  room.onMessage('*', () => {});
  room.reconnection.enabled = false;
  const { match } = matchMaker.getLocalRoomById(room.roomId) as unknown as { match: Match };
  for (let i = 0; i < 500 && match.state.status === 'rolePick'; i++)
    await new Promise((r) => setTimeout(r, 10));
  await room.leave();
  return match;
}

it('the person plays the Builder and no bot is offered it as a free role', async () => {
  for (let i = 0; i < 6; i++) {
    const match = await settledFirstGame();
    const pick = match.journal.find((e) => e.action.type === 'PICK_ROLE' && e.actor !== 'system');
    const resolve = match.journal.find((e) => e.action.type === 'SYS_ROLE_RESOLVE')?.action;
    if (pick === undefined || resolve?.type !== 'SYS_ROLE_RESOLVE') throw new Error('no roles');
    // Everyone picked: the room settled at once, not on the timer.
    expect(resolve.randomPicks).toEqual({});
    expect(resolve.freeOrder.at(-1)).toBe('builder');
    expect(match.state.seats.find((s) => s.seat === pick.actor)?.role).toBe('builder');
  }
}, 30_000);
