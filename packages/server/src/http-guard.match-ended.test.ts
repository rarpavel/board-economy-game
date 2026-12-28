/**
 * Backlog C15, D08 (spec §25 З459): a rejoin of a match that ended for good (its room closed after the results) hears
 * «match ended» with the same 522 an older client reads as before; any other room it does not have stays plain 522.
 */
import { createServer } from 'node:net';
import { type Server } from '@colyseus/core';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { endedForGood, FINISHED_ROUTE_MS } from './deploy/routing.ts';
import { MATCH_ENDED_MESSAGE } from './http-guard.ts';
import { MatchRoom } from './match-room.ts';
import { createGameServer } from './server.ts';

const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });

const ENDED_IN_DB = '11111111-2222-4333-8444-000000000001';
const ENDED_HERE = '11111111-2222-4333-8444-000000000002';
const UNKNOWN = '11111111-2222-4333-8444-000000000003';

let server: Server;
let base = '';
beforeAll(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = createGameServer({
    matchEnded: (id) =>
      id === 'boom' ? Promise.reject(new Error('db down')) : Promise.resolve(id === ENDED_IN_DB),
  });
  await server.listen(port);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

async function rejoin(matchId: string): Promise<{ code: unknown; error: unknown }> {
  const res = await fetch(`${base}/matchmake/joinById/${matchId}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ protocolVersion: PROTOCOL_VERSION, matchId, seatToken: 'tok' }),
  });
  return (await res.json()) as { code: unknown; error: unknown };
}

describe('rejoin of a match with no room here (З459)', () => {
  it('a match the store says ended: 522 «match ended»', async () => {
    expect(await rejoin(ENDED_IN_DB)).toMatchObject({ code: 522, error: MATCH_ENDED_MESSAGE });
  });

  it('a match whose room closed here after the end: 522 «match ended», without the store', async () => {
    MatchRoom.noteEnded(ENDED_HERE);
    expect(await rejoin(ENDED_HERE)).toMatchObject({ code: 522, error: MATCH_ENDED_MESSAGE });
  });

  it('any other missing room keeps the plain 522 (a restart may still bring it back)', async () => {
    const r = await rejoin(UNKNOWN);
    expect(r.code).toBe(522);
    expect(r.error).not.toBe(MATCH_ENDED_MESSAGE);
  });
});

describe('endedForGood', () => {
  const row = (
    status: 'waiting' | 'playing' | 'paused' | 'finished' | 'abandoned',
    over: Partial<{ ownerMachine: string; leaseUntil: number; started: boolean }> = {},
  ) => ({ ownerMachine: 'a', leaseUntil: 1_000_000, status, started: true, ...over });

  it('a match in play or a waiting room is not over', () => {
    for (const s of ['waiting', 'playing', 'paused'] as const)
      expect(endedForGood(row(s), 'a', 2_000_000)).toBe(false);
    expect(endedForGood(null, 'a', 0)).toBe(false);
  });

  it('abandoned after its start is over; a waiting room closed without a start keeps its notice', () => {
    expect(endedForGood(row('abandoned'), 'b', 0)).toBe(true);
    expect(endedForGood(row('abandoned', { started: false }), 'a', 0)).toBe(false);
  });

  it('finished: over on its own machine at once; on another machine once its results room cannot be open', () => {
    expect(endedForGood(row('finished'), 'a', 1_000_000)).toBe(true);
    expect(endedForGood(row('finished'), 'b', 1_000_000 + FINISHED_ROUTE_MS - 1)).toBe(false);
    expect(endedForGood(row('finished'), 'b', 1_000_000 + FINISHED_ROUTE_MS)).toBe(true);
  });
});
