/** D158, scenario audit r2 group 2 M-3: the end of a match keeps the seq a seat left at, for the meta step. */
import { randomUUID } from 'node:crypto';
import { ENGINE_VERSION } from '@rollisle/engine';
import { PROTOCOL_VERSION } from '@rollisle/protocol';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from './client.ts';
import { createMatch, finishMatch, startMatch } from './matches-repo.ts';
import { migrateDb } from './migrate.ts';
import { matchSeats } from './schema.ts';

let h: DbHandle;
const T0 = new Date('2026-12-23T12:00:00Z');

beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

describe('match_seats.left_seq', () => {
  it('is written at the end for a seat that left, and stays null for the others', async () => {
    const id = randomUUID();
    const machine = `m-${randomUUID()}`;
    await createMatch(h.db, {
      id,
      code: null,
      seats: 2,
      settings: { seats: 2, limitMin: 60 },
      ownerMachine: machine,
      leaseUntil: new Date(T0.getTime() + 60_000),
      engineVersion: ENGINE_VERSION,
      serverBuild: 'dev',
      protocolVersion: PROTOCOL_VERSION,
    });
    await startMatch(
      h.db,
      id,
      [
        { seat: 0, userId: null, tokenHash: null, botLevel: null },
        { seat: 1, userId: null, tokenHash: null, botLevel: null },
      ],
      T0,
    );
    expect(
      await finishMatch(h.db, id, machine, 'finished', T0, [
        { seat: 0, total: 30, substituted: 0 },
        { seat: 1, total: 30, substituted: 12, leftSeq: 77 },
      ]),
    ).toBe(true);
    const seq = async (seat: number): Promise<number | null | undefined> =>
      (
        await h.db
          .select({ leftSeq: matchSeats.leftSeq })
          .from(matchSeats)
          .where(and(eq(matchSeats.matchId, id), eq(matchSeats.seat, seat)))
      )[0]?.leftSeq;
    expect(await seq(0)).toBeNull();
    expect(await seq(1)).toBe(77);
  });
});
