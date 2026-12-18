/** #72 decision 3: which machine serves a matchmaking request or a WebSocket upgrade while two machines run. */
import { request as httpRequest } from 'node:http';
import { matchMaker, type Server } from '@colyseus/core';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGameServer } from '../server.ts';
import { decideRoute, installRouting, type RouteRow, type RoutingDeps } from './routing.ts';

const NOW = 1_000_000;
const live = (owner: string, status: RouteRow['status'] = 'playing'): RouteRow => ({
  ownerMachine: owner,
  leaseUntil: NOW + 5_000,
  status,
});
const expired = (owner: string, status: RouteRow['status'] = 'playing'): RouteRow => ({
  ownerMachine: owner,
  leaseUntil: NOW - 1,
  status,
});
const base = { self: 'm-new', draining: false, local: false, row: null, now: NOW };

describe('decideRoute', () => {
  it('serves everything when the process is not on Fly (no FLY_MACHINE_ID)', () => {
    const ctx = { ...base, self: null, draining: true, row: live('m-old') };
    expect(decideRoute({ kind: 'create' }, ctx)).toEqual({ kind: 'serve' });
    expect(decideRoute({ kind: 'match', matchId: 'x' }, ctx)).toEqual({ kind: 'serve' });
    expect(decideRoute({ kind: 'code', code: 'ABCDEF' }, ctx)).toEqual({ kind: 'serve' });
  });

  it('serves a room this process holds, whatever the row says', () => {
    const ctx = { ...base, local: true, row: live('m-old'), draining: true };
    expect(decideRoute({ kind: 'match', matchId: 'x' }, ctx)).toEqual({ kind: 'serve' });
    expect(decideRoute({ kind: 'code', code: 'ABCDEF' }, ctx)).toEqual({ kind: 'serve' });
  });

  it('create: served normally, replayed elsewhere by a draining machine', () => {
    expect(decideRoute({ kind: 'create' }, base)).toEqual({ kind: 'serve' });
    expect(decideRoute({ kind: 'create' }, { ...base, draining: true })).toEqual({
      kind: 'replay',
      target: 'elsewhere',
    });
  });

  it('a match owned by another machine with a live lease goes to that instance', () => {
    expect(decideRoute({ kind: 'match', matchId: 'x' }, { ...base, row: live('m-old') })).toEqual({
      kind: 'replay',
      target: { instance: 'm-old' },
    });
    expect(
      decideRoute({ kind: 'match', matchId: 'x' }, { ...base, row: live('m-old', 'paused') }),
    ).toEqual({ kind: 'replay', target: { instance: 'm-old' } });
  });

  it('a waiting room code of another live machine goes to that instance', () => {
    const ctx = { ...base, row: live('m-old', 'waiting') };
    expect(decideRoute({ kind: 'code', code: 'ABCDEF' }, ctx)).toEqual({
      kind: 'replay',
      target: { instance: 'm-old' },
    });
    expect(decideRoute({ kind: 'code', code: 'ABCDEF' }, { ...ctx, draining: true })).toEqual({
      kind: 'replay',
      target: { instance: 'm-old' },
    });
  });

  it('a live match whose owner let the lease run out is claimed here', () => {
    expect(
      decideRoute({ kind: 'match', matchId: 'x' }, { ...base, row: expired('m-old') }),
    ).toEqual({ kind: 'claim' });
  });

  it('a draining machine does not claim: it sends the match elsewhere', () => {
    expect(
      decideRoute(
        { kind: 'match', matchId: 'x' },
        { ...base, draining: true, row: expired('m-gone') },
      ),
    ).toEqual({ kind: 'replay', target: 'elsewhere' });
  });

  it('unknown matches, dead waiting rooms and rows of this machine are served (the room answers 404)', () => {
    expect(decideRoute({ kind: 'match', matchId: 'x' }, base)).toEqual({ kind: 'serve' });
    expect(decideRoute({ kind: 'code', code: 'ZZZZZZ' }, base)).toEqual({ kind: 'serve' });
    expect(
      decideRoute({ kind: 'code', code: 'ABCDEF' }, { ...base, row: expired('m-old', 'waiting') }),
    ).toEqual({ kind: 'serve' });
    expect(decideRoute({ kind: 'match', matchId: 'x' }, { ...base, row: live('m-new') })).toEqual({
      kind: 'serve',
    });
  });
});

describe('installRouting on a real server', () => {
  const PORT = 31_000 + (process.pid % 1000);
  let server: Server;
  let rows = new Map<string, RouteRow>();
  let draining = false;
  const claimed: string[] = [];
  // Mutable so single tests can swap a dependency.
  let deps: { -readonly [K in keyof RoutingDeps]: RoutingDeps[K] };

  beforeAll(async () => {
    server = createGameServer();
    deps = {
      self: 'm-new',
      draining: () => draining,
      isLocalRoom: (id) => matchMaker.getLocalRoomById(id) !== undefined,
      hasLocalCode: () => false,
      byId: (id) => Promise.resolve(rows.get(`id:${id}`) ?? null),
      byCode: (code) => Promise.resolve(rows.get(`code:${code}`) ?? null),
      claim: (id) => {
        claimed.push(id);
        return Promise.resolve('restored');
      },
      now: () => NOW,
    };
    installRouting(server, deps);
    await server.listen(PORT);
  });

  afterAll(async () => {
    await server.gracefullyShutdown(false);
  });

  const matchmake = (method: string, room: string, body: unknown): Promise<Response> =>
    fetch(`http://127.0.0.1:${PORT}/matchmake/${method}/${room}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('joinById of a match on another machine answers with fly-replay instance', async () => {
    rows = new Map([['id:00000000-0000-4000-8000-000000000001', live('m-old')]]);
    const res = await matchmake('joinById', '00000000-0000-4000-8000-000000000001', {
      protocolVersion: PROTOCOL_VERSION,
    });
    expect(res.headers.get('fly-replay')).toBe('instance=m-old');
  });

  it('join by code of another machine answers with fly-replay instance', async () => {
    rows = new Map([['code:ABCDEF', live('m-old', 'waiting')]]);
    const res = await matchmake('join', 'match', {
      protocolVersion: PROTOCOL_VERSION,
      code: 'ABCDEF',
    });
    expect(res.headers.get('fly-replay')).toBe('instance=m-old');
  });

  it('create on a draining machine answers with fly-replay elsewhere', async () => {
    rows = new Map();
    draining = true;
    try {
      const res = await matchmake('create', 'match', { protocolVersion: PROTOCOL_VERSION });
      expect(res.headers.get('fly-replay')).toBe('elsewhere=true');
    } finally {
      draining = false;
    }
  });

  it('an expired owner is claimed before Colyseus answers', async () => {
    rows = new Map([['id:00000000-0000-4000-8000-000000000002', expired('m-gone')]]);
    const res = await matchmake('joinById', '00000000-0000-4000-8000-000000000002', {
      protocolVersion: PROTOCOL_VERSION,
    });
    expect(res.headers.get('fly-replay')).toBeNull();
    expect(claimed).toContain('00000000-0000-4000-8000-000000000002');
  });

  it('a claim lost to another machine is routed to the winner', async () => {
    const id = '00000000-0000-4000-8000-000000000004';
    rows = new Map([[`id:${id}`, expired('m-gone')]]);
    const original = deps.claim;
    deps.claim = () => {
      rows = new Map([[`id:${id}`, live('m-other')]]);
      return Promise.resolve('taken');
    };
    try {
      const res = await matchmake('joinById', id, { protocolVersion: PROTOCOL_VERSION });
      expect(res.headers.get('fly-replay')).toBe('instance=m-other');
    } finally {
      deps.claim = original;
    }
  });

  it('a non-UUID match id is served without a lookup', async () => {
    let lookups = 0;
    const original = deps.byId;
    deps.byId = () => {
      lookups += 1;
      return Promise.resolve(live('m-old'));
    };
    try {
      const res = await matchmake('joinById', 'not-a-uuid', { protocolVersion: PROTOCOL_VERSION });
      expect(res.headers.get('fly-replay')).toBeNull();
      expect(lookups).toBe(0);
    } finally {
      deps.byId = original;
    }
  });

  it('a WebSocket upgrade for another machine is answered with fly-replay, not upgraded', async () => {
    rows = new Map([['id:00000000-0000-4000-8000-000000000003', live('m-old')]]);
    const answer = await new Promise<{ status: number; replay: string | undefined }>(
      (resolve, reject) => {
        const req = httpRequest({
          host: '127.0.0.1',
          port: PORT,
          path: '/someprocess/00000000-0000-4000-8000-000000000003?sessionId=abc',
          headers: {
            Connection: 'Upgrade',
            Upgrade: 'websocket',
            'Sec-WebSocket-Version': '13',
            'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
          },
        });
        req.on('response', (res) => {
          resolve({ status: res.statusCode ?? 0, replay: res.headers['fly-replay'] as string });
          res.resume();
        });
        req.on('upgrade', () => reject(new Error('upgraded')));
        req.on('error', reject);
        req.end();
      },
    );
    expect(answer.replay).toBe('instance=m-old');
    expect(answer.status).not.toBe(101);
  });
});
