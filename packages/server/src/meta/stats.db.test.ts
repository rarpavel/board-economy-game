/**
 * З650 on Postgres: `statsOf` counts the player's own finished matches; left matches, other players and a deleted
 * account do not count.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { matchResults, matches } from '../db/schema.ts';
import { DELETE_STEPS } from '../accounts/delete.ts';
import { historyOf } from './history.ts';
import { statsOf } from './stats.ts';

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

interface Seat {
  readonly user: string;
  readonly place: number;
  readonly role: string | null;
  readonly rents: number;
  readonly zero?: string;
}

/** A finished match of `day` December with these seats. */
async function match(day: number, seats: readonly Seat[]): Promise<void> {
  const id = randomUUID();
  const finishedAt = new Date(Date.UTC(2026, 11, day));
  await h.db.insert(matches).values({
    id,
    status: 'finished',
    ownerMachine: 'm-stats',
    leaseUntil: finishedAt,
    engineVersion: 'test',
    serverBuild: 'test',
    protocolVersion: 1,
    seats: 4,
    settings: {},
    finishedAt,
  });
  await h.db.insert(matchResults).values(
    seats.map((s, seat) => ({
      matchId: id,
      seat,
      userId: s.user,
      place: s.place,
      xp: 0,
      xpBreakdown: { zero: s.zero ?? null },
      countedWin: false,
      countedProgress: false,
      leagueEligible: false,
      finishedAt,
      facts: { role: s.role, rentReceived: s.rents },
    })),
  );
}

const NONE = { matches: 0, wins: 0, role: null, rents: 0 };

describe('statsOf (З650)', () => {
  it('matches, wins, the most played role and rents of this player only', async () => {
    const [me, other] = [randomUUID(), randomUUID()];
    await match(1, [
      { user: me, place: 1, role: 'logist', rents: 4 },
      { user: other, place: 2, role: 'builder', rents: 9 },
    ]);
    await match(2, [{ user: me, place: 3, role: 'logist', rents: 0 }]);
    await match(3, [{ user: me, place: 1, role: 'builder', rents: 5 }]);
    expect(await statsOf(h.db, me)).toEqual({ matches: 3, wins: 2, role: 'logist', rents: 9 });
    expect(await statsOf(h.db, other)).toEqual({ matches: 1, wins: 0, role: 'builder', rents: 9 });
    expect(await statsOf(h.db, randomUUID())).toEqual(NONE);
  });

  it('equally frequent roles: the latest played; a match without a role still counts', async () => {
    const me = randomUUID();
    await match(1, [{ user: me, place: 2, role: 'financier', rents: 1 }]);
    await match(4, [{ user: me, place: 2, role: 'traveler', rents: 1 }]);
    await match(5, [{ user: me, place: 2, role: null, rents: 1 }]);
    expect(await statsOf(h.db, me)).toEqual({ matches: 3, wins: 0, role: 'traveler', rents: 3 });
  });

  it('a left match counts neither here nor in «Останні партії»', async () => {
    const me = randomUUID();
    await match(1, [{ user: me, place: 4, role: 'logist', rents: 3, zero: 'leave' }]);
    await match(2, [{ user: me, place: 4, role: 'logist', rents: 3, zero: 'earlySurrender' }]);
    expect(await statsOf(h.db, me)).toEqual(NONE);
    expect(await historyOf(h.db, me)).toEqual([]);
  });

  it('deleting the account takes the numbers away', async () => {
    const me = randomUUID();
    await match(1, [{ user: me, place: 1, role: 'logist', rents: 3 }]);
    const step = DELETE_STEPS.find((s) => s.name === 'matchResults');
    await h.db.transaction(async (tx) => step?.run(tx, [me]));
    expect(await statsOf(h.db, me)).toEqual(NONE);
  });
});
