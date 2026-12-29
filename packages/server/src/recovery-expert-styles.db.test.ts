/**
 * Spec §25 З901: another server that rebuilds a match deals the expert bots the characters they had, also when a friend
 * has taken a bot's seat since the start.
 */
import { randomUUID } from 'node:crypto';
import { matchMaker } from '@colyseus/core';
import { dealStyles, type Bot } from '@rollisle/bots';
import { ENGINE_VERSION } from '@rollisle/engine';
import type { SeatId } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from './db/client.ts';
import { appendActions, createMatch, startMatch, takeBotSeat } from './db/matches-repo.ts';
import { migrateDb } from './db/migrate.ts';
import { PgMatchStore } from './db/pg-store.ts';
import { dealStart, matchSetup } from './deal.ts';
import { hashToken, Lobby } from './lobby.ts';
import { Match } from './match.ts';
import { MatchRoom } from './match-room.ts';
import { StorageHealth } from './persistence.ts';
import { resetShutdownForTests, restoreMatch, shutdown } from './recovery.ts';
import { seededRng } from './rng.test-util.ts';
import { createGameServer } from './server.ts';

const MACHINE = `m-expert-styles-${process.pid}`;
const SEATS = 4;
let h: DbHandle;

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.db.execute(
    `update matches set status = 'abandoned' where status in ('playing', 'paused') and owner_machine = '${MACHINE}'`,
  );
  MatchRoom.persistence = null;
  await h.close();
});

it('the bots left at the table keep their characters', async () => {
  const rng = seededRng(5);
  const lobby = new Lobby(SEATS);
  const host = lobby.join();
  const table = lobby.start(0, rng);
  if (host === null || typeof table === 'string') throw new Error('not started');
  const match = Match.start(dealStart(matchSetup(SEATS), table.seatOrder, rng), rng);
  const hostSeat = lobby.seatOf(0);
  const bots = table.participants.flatMap((p, seat) => (p.kind === 'bot' ? [seat as SeatId] : []));
  const [low, ...rest] = bots;
  if (low === undefined || rest.length !== 2) throw new Error('three bots expected');

  const id = randomUUID();
  await createMatch(h.db, {
    id,
    code: null,
    seats: SEATS,
    settings: { protocolVersion: PROTOCOL_VERSION, seats: SEATS },
    ownerMachine: MACHINE,
    leaseUntil: new Date(Date.now() + 60_000),
    engineVersion: ENGINE_VERSION,
    serverBuild: 'test',
    protocolVersion: PROTOCOL_VERSION,
  });
  await startMatch(
    h.db,
    id,
    table.participants.map((_, seat) => ({
      seat,
      userId: null,
      tokenHash: seat === hostSeat ? hashToken(host.seatToken) : null,
      botLevel: seat === hostSeat ? null : 'expert',
    })),
    new Date(),
  );
  await appendActions(h.db, id, MACHINE, 0, match.journal, {
    seq: match.state.seq,
    state: match.state,
    room: { v: 1, clockMs: 0 },
  });
  const dealt = dealStyles(id, bots);
  const taken = lobby.takeBotSeat(low, null);
  if (taken === null) throw new Error('seat not taken');
  const tokenHash = hashToken(taken.seatToken);
  expect(
    await takeBotSeat(h.db, id, MACHINE, { seat: low, userId: null, tokenHash, joinedSeq: 1 }),
  ).toBe(true);

  resetShutdownForTests();
  MatchRoom.persistence = {
    store: new PgMatchStore(h.db, MACHINE, 'test'),
    health: new StorageHealth(),
  };
  const server = createGameServer();
  await matchMaker.onReady;
  try {
    expect(await restoreMatch(h.db, id, MACHINE)).toBe('restored');
    const room = matchMaker.getLocalRoomById(id) as unknown as {
      bots: { bots: ReadonlyMap<SeatId, Bot> };
    };
    const styles = [...room.bots.bots].map(([seat, bot]) => [seat, bot.style]);
    expect(styles).toEqual(rest.map((seat) => [seat, dealt.get(seat)]));
  } finally {
    await shutdown(server, { db: h.db, machineId: MACHINE, exit: () => undefined });
  }
});
