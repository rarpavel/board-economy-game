/**
 * Lobby crash (spec §25 З512): a rejoin of a waiting room lost with a server crash (waiting rooms are not restored)
 * hears «lobby lost» with the same 522 an older client reads as before; any other missing room stays plain 522.
 */
import { createServer } from 'node:net';
import { type Server } from '@colyseus/core';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { lobbyLost } from './deploy/routing.ts';
import { LOBBY_LOST_MESSAGE, MATCH_ENDED_MESSAGE } from './http-guard.ts';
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

const LOST = '11111111-2222-4333-8444-000000000011';
const OTHER = '11111111-2222-4333-8444-000000000012';
const CLOSED_HERE = '11111111-2222-4333-8444-000000000013';

let server: Server;
let base = '';
beforeAll(async () => {
  const port = await freePort();
  base = `http://127.0.0.1:${port}`;
  server = createGameServer({
    lobbyLost: (id) => Promise.resolve(id === LOST || id === CLOSED_HERE),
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

describe('rejoin of a waiting room lost with a crash (З512)', () => {
  it('522 «lobby lost»', async () => {
    expect(await rejoin(LOST)).toMatchObject({ code: 522, error: LOBBY_LOST_MESSAGE });
  });

  it('a waiting room closed here (expired, emptied) is not lost with a crash, whatever its row still says', async () => {
    MatchRoom.noteLobbyClosed(CLOSED_HERE);
    expect((await rejoin(CLOSED_HERE)).error).not.toBe(LOBBY_LOST_MESSAGE);
  });

  it('any other missing room keeps the plain 522', async () => {
    const r = await rejoin(OTHER);
    expect(r.code).toBe(522);
    expect([LOBBY_LOST_MESSAGE, MATCH_ENDED_MESSAGE]).not.toContain(r.error);
  });
});

describe('lobbyLost', () => {
  const row = (
    status: 'waiting' | 'playing' | 'paused' | 'finished' | 'abandoned',
    over: Partial<{ ownerMachine: string; leaseUntil: number }> = {},
  ) => ({ ownerMachine: 'a', leaseUntil: 1_000_000, status, ...over });

  it('a waiting room of this machine is lost, even with a lease the new process renewed', () => {
    expect(lobbyLost(row('waiting'), 'a', 0)).toBe(true);
  });

  it('a waiting room of another machine: lost only once its lease ran out', () => {
    expect(lobbyLost(row('waiting', { ownerMachine: 'b' }), 'a', 999_999)).toBe(false);
    expect(lobbyLost(row('waiting', { ownerMachine: 'b' }), 'a', 1_000_000)).toBe(true);
  });

  it('a match, an ended room or none is not a lost waiting room', () => {
    for (const s of ['playing', 'paused', 'finished', 'abandoned'] as const)
      expect(lobbyLost(row(s), 'a', 2_000_000)).toBe(false);
    expect(lobbyLost(null, 'a', 0)).toBe(false);
  });
});
