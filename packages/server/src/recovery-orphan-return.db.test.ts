/**
 * Scenario audit r7 group 3 (spec §25 З407): an urgent rollout took the old slot down after the new one had booted, so
 * a match in play (paused for a closed tab, or not) has an expired lease and no machine answers for it. The player
 * who comes back first asks `GET /api/me/match` on the new slot: the match is claimed there and named; two at once
 * get one room; a pause that ran out meanwhile ends the match instead of bringing it back.
 */
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { PROTOCOL_VERSION, ServerMessage } from '@rollisle/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createAuth, type GameAuth } from './auth/auth.ts';
import { connect, databaseUrl, type DbHandle } from './db/client.ts';
import { loadForRecovery } from './db/matches-repo.ts';
import { migrateDb } from './db/migrate.ts';
import { PgMatchStore } from './db/pg-store.ts';
import type { ClaimOutcome } from './deploy/routing.ts';
import { MatchRoom } from './match-room.ts';
import { StorageHealth } from './persistence.ts';
import { ME_MATCH_PATH } from './profile.ts';
import { claimOrphansOf, resetShutdownForTests, restoreMatch, shutdown } from './recovery.ts';
import { createGameServer, MATCH_ROOM } from './server.ts';

const OLD = `m-orphan-old-${process.pid}`;
const NEW = `m-orphan-new-${process.pid}`;
const MIN = 60_000;
let h: DbHandle;
let auth: GameAuth;

/** A port the OS has just given out (tech-lead audit r1 M1). */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
  auth = createAuth({
    secret: 'test-secret-0123456789-abcdefghijklmnop',
    db: null,
    webOrigin: null,
  });
  MatchRoom.auth = auth;
});
afterAll(async () => {
  // Live rows this file handed over (expired leases): a later boot restore in another file would claim them.
  await h.db.execute(
    `update matches set status = 'abandoned' where status in ('playing', 'paused') and owner_machine in ('${OLD}', '${NEW}')`,
  );
  MatchRoom.persistence = null;
  MatchRoom.auth = null;
  await h.close();
});
afterEach(() => {
  MatchRoom.now = () => Date.now();
});

interface Slot {
  readonly server: Server;
  readonly endpoint: string;
  readonly claims: string[];
}

/** One slot; the new one claims a match nobody holds when its player looks for it (no boot restore: it booted earlier). */
async function slot(machine: string): Promise<Slot> {
  resetShutdownForTests();
  MatchRoom.persistence = {
    store: new PgMatchStore(h.db, machine, 'test'),
    health: new StorageHealth(),
  };
  const claims: string[] = [];
  const claiming = new Map<string, Promise<ClaimOutcome>>();
  const claim = (id: string): Promise<ClaimOutcome> => {
    const pending = claiming.get(id);
    if (pending !== undefined) return pending;
    if (matchMaker.getLocalRoomById(id) !== undefined) return Promise.resolve('restored');
    claims.push(id);
    const p = restoreMatch(h.db, id, machine).then((r): ClaimOutcome =>
      r === 'restored' || r === 'taken' ? r : 'gone',
    );
    claiming.set(id, p);
    void p.finally(() => claiming.delete(id));
    return p;
  };
  const server = createGameServer({
    auth,
    claimOrphansOf: (userId) => claimOrphansOf(h.db, userId, machine, claim),
  });
  const port = await freePort();
  await server.listen(port);
  return { server, endpoint: `http://127.0.0.1:${port}`, claims };
}

async function guest(endpoint: string): Promise<string> {
  const res = await fetch(`${endpoint}/api/auth/sign-in/anonymous`, { method: 'POST' });
  return ((await res.json()) as { token: string }).token;
}

async function myMatch(endpoint: string, token: string): Promise<string | null> {
  const res = await fetch(`${endpoint}${ME_MATCH_PATH}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(res.status).toBe(200);
  return ((await res.json()) as { matchId: string | null }).matchId;
}

interface Player {
  readonly room: Room;
  readonly inbox: ServerMessage[];
}

function track(room: Room): Player {
  const inbox: ServerMessage[] = [];
  for (const t of ['joined', 'lobby', 'welcome', 'state', 'presence']) {
    room.onMessage(t, (m: unknown) => inbox.push(ServerMessage.parse(m)));
  }
  room.reconnection.enabled = false;
  return { room, inbox };
}

async function until<T>(
  get: () => T | undefined | Promise<T | undefined>,
  what: string,
): Promise<T> {
  for (let i = 0; i < 500; i++) {
    const v = await get();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error(`timed out waiting for ${what}`);
}

function last<T extends ServerMessage['type']>(
  p: Player,
  type: T,
): Extract<ServerMessage, { type: T }> | undefined {
  for (let i = p.inbox.length - 1; i >= 0; i--) {
    const m = p.inbox[i];
    if (m?.type === type) return m as Extract<ServerMessage, { type: T }>;
  }
  return undefined;
}

interface Internals {
  match: { state: { status: string }; journal: { action: { type: string } }[] } | null;
  solo: { paused: boolean; pausedMs(now: number): number } | null;
}
const internals = (id: string): Internals | undefined =>
  matchMaker.getLocalRoomById(id) as unknown as Internals | undefined;

/** A match of `tokens` (the first one hosts) on `s`, past its start; bots fill the other seats. */
async function started(s: Slot, tokens: string[]): Promise<{ matchId: string; players: Player[] }> {
  const client = (token: string): Client => {
    const c = new Client(s.endpoint);
    c.auth.token = token;
    return c;
  };
  const [first, ...rest] = tokens;
  if (first === undefined) throw new Error('no host');
  const host = track(
    await client(first).create(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, seats: 3 }),
  );
  const code = (await until(() => last(host, 'lobby'), 'lobby')).code;
  const players = [host];
  for (const token of rest)
    players.push(
      track(await client(token).join(MATCH_ROOM, { protocolVersion: PROTOCOL_VERSION, code })),
    );
  await until(
    () => (last(host, 'lobby')?.members.length === tokens.length ? true : undefined),
    'lobby full',
  );
  host.room.send('host', { type: 'start' });
  for (const p of players) {
    const seat = (await until(() => last(p, 'welcome'), 'welcome')).seat;
    if (seat === null) throw new Error('no seat');
    const role = await until(() => last(p, 'state')?.state.rolePick?.offers[seat]?.[0], 'offer');
    p.room.send('action', {
      clientActionId: randomUUID(),
      seatId: seat,
      action: { type: 'PICK_ROLE', role },
    });
  }
  // Past the role pick (the bots pick on their own), so an end by capital needs no role timer.
  await until(
    () => (last(host, 'state')?.state.status === 'playing' ? true : undefined),
    'playing',
  );
  const matchId = (await until(() => last(host, 'joined'), 'joined')).matchId;
  return { matchId, players };
}

/** The old slot goes down (urgent: its matches handed over, nobody claims them yet). */
async function oldSlotGone(s: Slot): Promise<void> {
  await shutdown(s.server, { db: h.db, machineId: OLD, exit: () => undefined });
  await new Promise((r) => setTimeout(r, 20));
}

describe('a match nobody holds after an urgent rollout (З407)', () => {
  it('solo paused for a closed tab: the new slot claims it on «Повернутися», still paused, the pause counted on', async () => {
    const old = await slot(OLD);
    const token = await guest(old.endpoint);
    const { matchId, players } = await started(old, [token]);
    await players[0]?.room.leave(false);
    await until(
      () => (internals(matchId)?.solo?.paused === true ? true : undefined),
      'solo paused',
    );
    await until(
      async () =>
        (await loadForRecovery(h.db, matchId))?.match.status === 'paused' ? true : undefined,
      'stored paused',
    );
    await oldSlotGone(old);

    const fresh = await slot(NEW);
    MatchRoom.now = () => Date.now() + 5 * MIN;
    expect(await myMatch(fresh.endpoint, token)).toBe(matchId);
    const room = internals(matchId);
    expect(room?.solo?.paused).toBe(true);
    expect(room?.solo?.pausedMs(MatchRoom.now())).toBeGreaterThanOrEqual(5 * MIN);
    expect(room?.match?.state.status).not.toBe('finished');
    await shutdown(fresh.server, { db: h.db, machineId: NEW, exit: () => undefined });
  });

  it('two players asking at once get the same match and one room', async () => {
    const old = await slot(OLD);
    const tokenA = await guest(old.endpoint);
    const tokenB = await guest(old.endpoint);
    const { matchId, players } = await started(old, [tokenA, tokenB]);
    for (const p of players) await p.room.leave(false);
    await oldSlotGone(old);

    const fresh = await slot(NEW);
    const [a, b] = await Promise.all([
      myMatch(fresh.endpoint, tokenA),
      myMatch(fresh.endpoint, tokenB),
    ]);
    expect(a).toBe(matchId);
    expect(b).toBe(matchId);
    expect(fresh.claims.filter((id) => id === matchId)).toHaveLength(1);
    expect(internals(matchId)?.match?.state.status).not.toBe('finished');
    await shutdown(fresh.server, { db: h.db, machineId: NEW, exit: () => undefined });
  });

  it('a pause that ran out meanwhile ends the match (SYS_NO_HUMANS) instead of bringing it back', async () => {
    const old = await slot(OLD);
    const token = await guest(old.endpoint);
    const { matchId, players } = await started(old, [token]);
    await players[0]?.room.leave(false);
    await until(
      () => (internals(matchId)?.solo?.paused === true ? true : undefined),
      'solo paused',
    );
    await oldSlotGone(old);

    const fresh = await slot(NEW);
    MatchRoom.now = () => Date.now() + 31 * MIN;
    // Not offered: the room applied the end before the answer.
    expect(await myMatch(fresh.endpoint, token)).toBeNull();
    expect(fresh.claims).toContain(matchId);
    await until(
      async () =>
        ['finished', 'abandoned'].includes(
          (await loadForRecovery(h.db, matchId))?.match.status ?? '',
        )
          ? true
          : undefined,
      'ended',
    );
    const rec = await loadForRecovery(h.db, matchId);
    expect(rec?.journal.some((e) => e.action.type === 'SYS_NO_HUMANS')).toBe(true);
    await shutdown(fresh.server, { db: h.db, machineId: NEW, exit: () => undefined });
  });
});
