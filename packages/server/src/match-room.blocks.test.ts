/** #110 decision 5: a block between the joiner and anyone in the waiting room refuses a code join, generically. */
import { type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { MatchRoom } from './match-room.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const PORT = 12_000 + (process.pid % 1000);
const ENDPOINT = `http://127.0.0.1:${PORT}`;

let server: Server;
let auth: GameAuth;
/** Pairs «a|b» with a block either way. */
const pairs = new Set<string>();
let failing = false;

beforeAll(async () => {
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
  MatchRoom.blocks = {
    blockedAmong: async (userId, others) => {
      await new Promise((r) => setTimeout(r, 30));
      if (failing) throw new Error('db down');
      return others.filter((o) => pairs.has(`${userId}|${o}`) || pairs.has(`${o}|${userId}`));
    },
  };
  server = createGameServer({ auth });
  await server.listen(PORT);
});

afterAll(async () => {
  MatchRoom.auth = null;
  MatchRoom.blocks = null;
  await server.gracefullyShutdown(false);
});

afterEach(() => {
  pairs.clear();
  failing = false;
});

interface Guest {
  readonly token: string;
  readonly userId: string;
}

async function guest(): Promise<Guest> {
  const res = await fetch(`${ENDPOINT}/api/auth/sign-in/anonymous`, { method: 'POST' });
  const body = (await res.json()) as { token: string; user: { id: string } };
  return { token: body.token, userId: body.user.id };
}

function client(g: Guest): Client {
  const c = new Client(ENDPOINT);
  c.auth.token = g.token;
  return c;
}

async function host(g: Guest, seats = 4): Promise<{ room: Room; code: string }> {
  const room = await client(g).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats });
  room.reconnection.enabled = false;
  const code = await new Promise<string>((resolve) =>
    room.onMessage('lobby', (m: unknown) => {
      const msg = ServerMessage.parse(m);
      if (msg.type === 'lobby') resolve(msg.code);
    }),
  );
  return { room, code };
}

const join = (g: Guest, code: string): Promise<Room> =>
  client(g).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code });

const refusal = (p: Promise<Room>): Promise<string> =>
  p.then(
    async (r) => {
      await r.leave();
      return 'joined';
    },
    (e: unknown) => `${(e as { code?: number }).code} ${(e as Error).message}`,
  );

describe('blocks and code joins (#110 decision 5)', () => {
  it('a block with the host either way refuses with the gone-room answer; others join', async () => {
    const [h, x, y] = await Promise.all([guest(), guest(), guest()]);
    const { room, code } = await host(h);
    pairs.add(`${h.userId}|${x.userId}`);
    expect(await refusal(join(x, code))).toBe('403 room unavailable');
    pairs.clear();
    pairs.add(`${x.userId}|${h.userId}`);
    expect(await refusal(join(x, code))).toBe('403 room unavailable');
    expect(await refusal(join(y, code))).toBe('joined');
    await room.leave();
  });

  it('a block with a non-host member counts too; two blocked people joining at once: only one gets in', async () => {
    const [h, x, y] = await Promise.all([guest(), guest(), guest()]);
    const { room, code } = await host(h);
    pairs.add(`${x.userId}|${y.userId}`);
    const results = await Promise.allSettled([join(x, code), join(y, code)]);
    const joined = results.filter((r) => r.status === 'fulfilled');
    expect(joined).toHaveLength(1);
    const rejected = results.find((r) => r.status === 'rejected');
    expect(String((rejected as PromiseRejectedResult).reason)).toContain('room unavailable');
    for (const r of joined) await (r as PromiseFulfilledResult<Room>).value.leave();
    await room.leave();
  });

  it('a failed block check refuses with 503, not a silent pass', async () => {
    const [h, x] = await Promise.all([guest(), guest()]);
    const { room, code } = await host(h);
    failing = true;
    expect(await refusal(join(x, code))).toBe('503 storage unavailable');
    await room.leave();
  });
});
