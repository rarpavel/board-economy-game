/** ADR 0009: routing between the two server containers of the VPS (proxy relay instead of fly-replay). */
import type { AddressInfo } from 'node:net';
import { request as httpRequest } from 'node:http';
import { matchMaker, ServerError, type Server } from '@colyseus/core';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGameServer } from '../server.ts';
import { forwardMatchmaking, peersFromEnv } from './forward.ts';
import { httpServerOf } from './http-server.ts';
import { installOpsRoutes } from './ops-http.ts';
import {
  FORWARDED_HEADER,
  installRouting,
  proxyTarget,
  ROUTE_HEADER,
  type ForwardCall,
  type RouteRow,
} from './routing.ts';

const NOW = 1_000_000;
const live = (owner: string, status: RouteRow['status'] = 'playing'): RouteRow => ({
  ownerMachine: owner,
  leaseUntil: NOW + 5_000,
  status,
});

describe('proxyTarget', () => {
  const peers = ['server-a', 'server-b'];
  it('elsewhere is the other peer', () => {
    expect(proxyTarget('elsewhere', 'server-a', peers)).toBe('server-b');
    expect(proxyTarget('elsewhere', 'server-b', peers)).toBe('server-a');
  });
  it('an owner that is not a peer, or this instance, is not reached', () => {
    expect(proxyTarget({ instance: 'server-b' }, 'server-a', peers)).toBe('server-b');
    expect(proxyTarget({ instance: 'local' }, 'server-a', peers)).toBeNull();
    expect(proxyTarget({ instance: 'server-a' }, 'server-a', peers)).toBeNull();
    expect(proxyTarget('elsewhere', 'server-a', ['server-a'])).toBeNull();
  });
});

describe('peersFromEnv', () => {
  it('takes service names only', () => {
    expect(peersFromEnv('server-a, server-b')).toEqual(['server-a', 'server-b']);
    expect(peersFromEnv('server-a,evil.example.com:80,')).toEqual(['server-a']);
    expect(peersFromEnv(null)).toEqual([]);
  });
});

describe('forwardMatchmaking', () => {
  const call: ForwardCall = {
    method: 'joinById',
    roomName: '00000000-0000-4000-8000-000000000001',
    options: { protocolVersion: PROTOCOL_VERSION },
    headers: new Headers({
      authorization: 'Bearer t',
      origin: 'https://play.example',
      'x-forwarded-for': '203.0.113.7',
      'x-unrelated': 'dropped',
    }),
  };

  it('makes the same call on the other container and returns its seat reservation', async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const forward = forwardMatchmaking(2567, (url, init) => {
      seen.push({ url: String(url), init: init ?? {} });
      return Promise.resolve(Response.json({ roomId: 'r', sessionId: 's', processId: 'p' }));
    });
    await expect(forward('server-b', call)).resolves.toEqual({
      roomId: 'r',
      sessionId: 's',
      processId: 'p',
    });
    const [first] = seen;
    if (first === undefined) throw new Error('not forwarded');
    expect(first.url).toBe(
      'http://server-b:2567/matchmake/joinById/00000000-0000-4000-8000-000000000001',
    );
    const headers = new Headers(first.init.headers);
    expect(headers.get('authorization')).toBe('Bearer t');
    expect(headers.get('x-forwarded-for')).toBe('203.0.113.7');
    expect(headers.get(FORWARDED_HEADER)).toBe('1');
    expect(headers.get('x-unrelated')).toBeNull();
    expect(JSON.parse(String(first.init.body))).toEqual(call.options);
  });

  it('passes the error of the other container on with its code', async () => {
    const forward = forwardMatchmaking(2567, () =>
      Promise.resolve(Response.json({ code: 4212, error: 'room is full' }, { status: 400 })),
    );
    await expect(forward('server-b', call)).rejects.toMatchObject({
      code: 4212,
      message: 'room is full',
    });
  });

  it('an unreachable container is a 503, and a bad name is never asked', async () => {
    let calls = 0;
    const forward = forwardMatchmaking(2567, () => {
      calls += 1;
      return Promise.reject(new Error('ECONNREFUSED'));
    });
    await expect(forward('server-b', call)).rejects.toBeInstanceOf(ServerError);
    await expect(forward('evil.example.com:80', call)).rejects.toMatchObject({ code: 503 });
    expect(calls).toBe(1);
  });
});

describe('installRouting with the proxy relay on a real server', () => {
  let server: Server;
  let port = 0;
  let rows = new Map<string, RouteRow>();
  let draining = false;
  const forwarded: { instance: string; call: ForwardCall }[] = [];

  beforeAll(async () => {
    server = createGameServer();
    installOpsRoutes(server, {
      token: null,
      storageHealthy: () => false,
      draining: () => draining,
      drain: () => undefined,
    });
    installRouting(server, {
      self: 'server-a',
      draining: () => draining,
      isLocalRoom: (id) => matchMaker.getLocalRoomById(id) !== undefined,
      hasLocalCode: () => false,
      byId: (id) => Promise.resolve(rows.get(`id:${id}`) ?? null),
      byCode: (code) => Promise.resolve(rows.get(`code:${code}`) ?? null),
      claim: () => Promise.resolve('restored'),
      now: () => NOW,
      relay: {
        kind: 'proxy',
        peers: ['server-a', 'server-b'],
        forward: (instance, call) => {
          forwarded.push({ instance, call });
          return Promise.resolve({ roomId: 'from-b', sessionId: 's', processId: 'p-b' });
        },
      },
    });
    await server.listen(0);
    port = (httpServerOf(server).address() as AddressInfo).port;
  });

  afterAll(async () => {
    await server.gracefullyShutdown(false);
  });

  const matchmake = (
    method: string,
    room: string,
    body: unknown,
    headers: Record<string, string> = {},
  ): Promise<Response> =>
    fetch(`http://127.0.0.1:${port}/matchmake/${method}/${room}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });

  it('joinById of a match on the other container answers with that container’s reservation', async () => {
    forwarded.length = 0;
    const id = '00000000-0000-4000-8000-000000000011';
    rows = new Map([[`id:${id}`, live('server-b')]]);
    const res = await matchmake(
      'joinById',
      id,
      { protocolVersion: PROTOCOL_VERSION },
      { authorization: 'Bearer abc' },
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ roomId: 'from-b', processId: 'p-b' });
    expect(res.headers.get('fly-replay')).toBeNull();
    expect(forwarded).toHaveLength(1);
    expect(forwarded[0]?.instance).toBe('server-b');
    expect(forwarded[0]?.call.method).toBe('joinById');
    expect(forwarded[0]?.call.headers?.get('authorization')).toBe('Bearer abc');
  });

  it('a waiting room code of the other container is forwarded there', async () => {
    forwarded.length = 0;
    rows = new Map([['code:ABCDEF', live('server-b', 'waiting')]]);
    await matchmake('join', 'match', { protocolVersion: PROTOCOL_VERSION, code: 'ABCDEF' });
    expect(forwarded.map((f) => f.instance)).toEqual(['server-b']);
  });

  it('create on a draining container goes to the other one', async () => {
    forwarded.length = 0;
    rows = new Map();
    draining = true;
    try {
      const res = await matchmake('create', 'match', { protocolVersion: PROTOCOL_VERSION });
      expect(res.status).toBe(200);
      expect(forwarded.map((f) => f.instance)).toEqual(['server-b']);
    } finally {
      draining = false;
    }
  });

  it('a call forwarded by a peer is served where it lands, never sent on again', async () => {
    forwarded.length = 0;
    const id = '00000000-0000-4000-8000-000000000012';
    rows = new Map([[`id:${id}`, live('server-b')]]);
    await matchmake(
      'joinById',
      id,
      { protocolVersion: PROTOCOL_VERSION },
      { [FORWARDED_HEADER]: '1' },
    );
    expect(forwarded).toHaveLength(0);
  });

  it('an owner outside the peers (the single server before ADR 0009) is served here', async () => {
    forwarded.length = 0;
    const id = '00000000-0000-4000-8000-000000000013';
    rows = new Map([[`id:${id}`, live('local')]]);
    await matchmake('joinById', id, { protocolVersion: PROTOCOL_VERSION });
    expect(forwarded).toHaveLength(0);
  });

  const upgrade = (matchId: string): Promise<{ status: number; route: string | undefined }> =>
    new Promise((resolve, reject) => {
      const req = httpRequest({
        host: '127.0.0.1',
        port,
        path: `/someprocess/${matchId}?sessionId=abc`,
        headers: {
          Connection: 'Upgrade',
          Upgrade: 'websocket',
          'Sec-WebSocket-Version': '13',
          'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
        },
      });
      req.on('response', (res) => {
        resolve({ status: res.statusCode ?? 0, route: res.headers[ROUTE_HEADER] as string });
        res.resume();
      });
      req.on('upgrade', () => reject(new Error('upgraded')));
      req.on('error', reject);
      req.end();
    });

  it('a WebSocket upgrade for the other container names it for Caddy', async () => {
    const id = '00000000-0000-4000-8000-000000000014';
    rows = new Map([[`id:${id}`, live('server-b')]]);
    const answer = await upgrade(id);
    expect(answer.status).toBe(409);
    expect(answer.route).toBe('server-b');
  });

  it('/healthz/accepting: 200 while taking new matches, 503 while draining, storage aside', async () => {
    expect((await fetch(`http://127.0.0.1:${port}/healthz/accepting`)).status).toBe(200);
    draining = true;
    try {
      expect((await fetch(`http://127.0.0.1:${port}/healthz/accepting`)).status).toBe(503);
    } finally {
      draining = false;
    }
  });
});
