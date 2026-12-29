/** Spec §25 З950: starting challenges again and again has a window of its own, apart from ordinary rooms. */
import type { Server } from '@colyseus/core';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { CHALLENGE_LIMIT, LIMITS, MemoryRateLimitStore } from './rate-limit.ts';
import { createGameServer } from './server.ts';

const PORT = 16_000 + (process.pid % 1000);
const IP_HEADER = 'x-test-ip';
let server: Server;
beforeAll(async () => {
  server = createGameServer({
    ipPolicy: { header: IP_HEADER },
    limits: new MemoryRateLimitStore(),
  });
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

it('a challenge can be started many times and leaves the rooms with friends alone', async () => {
  const create = async (options: object): Promise<number> =>
    (
      await fetch(`http://127.0.0.1:${PORT}/matchmake/create/match`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [IP_HEADER]: '203.0.113.9' },
        body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, ...options }),
      })
    ).status;
  expect(CHALLENGE_LIMIT.max).toBeGreaterThan(LIMITS.createIp.max);
  for (let i = 0; i < CHALLENGE_LIMIT.max; i++)
    expect(await create({ challenge: 'group' })).toBe(200);
  expect(await create({ challenge: 'group' })).toBe(429);
  expect(await create({ seats: 2 })).toBe(200);
});
