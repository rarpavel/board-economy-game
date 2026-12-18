/** #72: `/healthz` for Fly checks and `POST /internal/drain` for the deploy script. */
import type { Server } from '@colyseus/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGameServer } from '../server.ts';
import { installOpsRoutes } from './ops-http.ts';

const PORT = 32_000 + (process.pid % 1000);
const URL_ = `http://127.0.0.1:${PORT}`;
let server: Server;
let healthy = true;
let draining = false;
let drains = 0;

beforeAll(async () => {
  server = createGameServer();
  installOpsRoutes(server, {
    token: 'secret-token',
    storageHealthy: () => healthy,
    draining: () => draining,
    drain: () => {
      drains += 1;
      draining = true;
    },
  });
  await server.listen(PORT);
});

afterAll(async () => {
  await server.gracefullyShutdown(false);
});

describe('/healthz', () => {
  it('200 when the process is up, the storage answers and the machine is not draining', async () => {
    healthy = true;
    draining = false;
    const res = await fetch(`${URL_}/healthz`);
    expect(res.status).toBe(200);
  });

  it('503 when the storage does not answer', async () => {
    healthy = false;
    draining = false;
    const res = await fetch(`${URL_}/healthz`);
    expect(res.status).toBe(503);
    healthy = true;
  });

  it('503 while draining', async () => {
    draining = true;
    const res = await fetch(`${URL_}/healthz`);
    expect(res.status).toBe(503);
    draining = false;
  });
});

describe('POST /internal/drain', () => {
  it('needs the bearer token', async () => {
    const before = drains;
    expect((await fetch(`${URL_}/internal/drain`, { method: 'POST' })).status).toBe(401);
    expect(
      (
        await fetch(`${URL_}/internal/drain`, {
          method: 'POST',
          headers: { authorization: 'Bearer wrong-token!' },
        })
      ).status,
    ).toBe(401);
    expect(drains).toBe(before);
  });

  it('starts the drain with the right token', async () => {
    const res = await fetch(`${URL_}/internal/drain`, {
      method: 'POST',
      headers: { authorization: 'Bearer secret-token' },
    });
    expect(res.status).toBe(202);
    expect(drains).toBe(1);
    draining = false;
  });

  it('is not served through the public edge proxy', async () => {
    const res = await fetch(`${URL_}/internal/drain`, {
      method: 'POST',
      headers: { authorization: 'Bearer secret-token', 'fly-client-ip': '203.0.113.7' },
    });
    expect(res.status).toBe(404);
    expect(drains).toBe(1);
  });

  it('only POST', async () => {
    const res = await fetch(`${URL_}/internal/drain`, {
      headers: { authorization: 'Bearer secret-token' },
    });
    expect(res.status).toBe(405);
  });
});

describe('without INTERNAL_TOKEN', () => {
  it('the drain route does not exist', async () => {
    const port = PORT + 1;
    const s = createGameServer();
    installOpsRoutes(s, {
      token: null,
      storageHealthy: () => true,
      draining: () => false,
      drain: () => {
        throw new Error('must not drain');
      },
    });
    await s.listen(port);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/internal/drain`, {
        method: 'POST',
        headers: { authorization: 'Bearer ' },
      });
      expect(res.status).toBe(404);
    } finally {
      await s.gracefullyShutdown(false);
    }
  });
});
