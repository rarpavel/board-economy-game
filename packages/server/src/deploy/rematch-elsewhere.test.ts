/** Network audit r2 N5: `POST /internal/rematch` on the accepting slot and the draining slot's call to it. */
import type { Server } from '@colyseus/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGameServer } from '../server.ts';
import { installOpsRoutes } from './ops-http.ts';
import type { PendingRematch } from '../match-room.ts';
import {
  forwardRematch,
  parseRematchBody,
  PendingRematchBody,
  REMATCH_PATH,
} from './rematch-elsewhere.ts';

const PORT = 12_000 + (process.pid % 1000);
const URL_ = `http://127.0.0.1:${PORT}${REMATCH_PATH}`;
let server: Server;
let draining = false;
const made: unknown[] = [];

const PENDING: PendingRematch = {
  seats: 3,
  settings: { limitMin: 40, learningPace: true },
  order: ['u1', null, 'u2'],
  members: [
    { userId: 'u1', finishedMatches: 3, botLevel: null, deviceHash: 'h1' },
    { userId: 'u2', finishedMatches: null, botLevel: 'easy' },
  ],
};

beforeAll(async () => {
  server = createGameServer();
  installOpsRoutes(server, {
    token: 'secret-token',
    storageHealthy: () => true,
    draining: () => draining,
    drain: () => undefined,
    rematch: (body) => {
      const p = parseRematchBody(body);
      if (p === null) return Promise.reject(new Error('invalid'));
      made.push(p);
      return Promise.resolve('00000000-0000-4000-8000-000000000001');
    },
  });
  await server.listen(PORT);
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
});

const toLocal = ((input: string, init: RequestInit) =>
  fetch(input.replace('server-b', '127.0.0.1'), init)) as typeof fetch;

describe('POST /internal/rematch', () => {
  it('a draining slot gets the room id made on the peer, with the members as sent', async () => {
    const send = forwardRematch(PORT, 'secret-token', toLocal);
    expect(await send('server-b', PENDING)).toBe('00000000-0000-4000-8000-000000000001');
    expect(made.at(-1)).toEqual(PENDING);
  });

  it('needs the bearer token and POST; never from the public edge', async () => {
    const body = JSON.stringify(PENDING);
    expect((await fetch(URL_, { method: 'POST', body })).status).toBe(401);
    expect(
      (await fetch(URL_, { method: 'POST', body, headers: { authorization: 'Bearer nope' } }))
        .status,
    ).toBe(401);
    expect((await fetch(URL_, { headers: { authorization: 'Bearer secret-token' } })).status).toBe(
      405,
    );
    expect(
      (
        await fetch(URL_, {
          method: 'POST',
          body,
          headers: { authorization: 'Bearer secret-token', 'fly-client-ip': '1.2.3.4' },
        })
      ).status,
    ).toBe(404);
  });

  it('a draining or failing peer answers 503, and the sender rejects', async () => {
    const send = forwardRematch(PORT, 'secret-token', toLocal);
    draining = true;
    await expect(send('server-b', PENDING)).rejects.toThrow(/503/);
    draining = false;
    await expect(send('server-b', { ...PENDING, members: [] })).rejects.toThrow(/503/);
    await expect(send('Bad Host', PENDING)).rejects.toThrow(/bad instance/);
  });

  it('the body schema refuses what a room could not seat', () => {
    expect(PendingRematchBody.safeParse(PENDING).success).toBe(true);
    expect(PendingRematchBody.safeParse({ ...PENDING, seats: 9 }).success).toBe(false);
    expect(
      PendingRematchBody.safeParse({
        ...PENDING,
        members: [{ userId: 'u1', finishedMatches: 1, botLevel: 'god' }],
      }).success,
    ).toBe(false);
  });
});
