/** Scenario audit g6 H2-H1 on Postgres: GET /api/items names purchases refunded in the last 30 days. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { grant, refundedItems, REFUNDED_SHOWN_MS, revoke } from './entitlements.ts';

const T0 = new Date('2027-03-01T12:00:00Z');
const at = (ms: number): Date => new Date(T0.getTime() + ms);

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: false,
  });
  return id;
}

const buy = async (userId: string, itemId: string): Promise<string> => {
  const tx = randomUUID();
  await grant(h.db, { userId, itemId, source: 'purchase', platform: 'web', transactionId: tx }, T0);
  return tx;
};

describe('refunded purchases (g6 H2-H1)', () => {
  it('a refunded purchase is listed for 30 days, then not', async () => {
    const a = await user();
    const tx = await buy(a, 'skin.test-a');
    expect(await refundedItems(h.db, a, T0)).toEqual([]);
    await revoke(h.db, 'web', tx, 'refunded', T0);
    expect(await refundedItems(h.db, a, at(1000))).toEqual(['skin.test-a']);
    expect(await refundedItems(h.db, a, at(REFUNDED_SHOWN_MS + 1000))).toEqual([]);
  });

  it('bought again after the refund: not listed; a revoked reward is not a refund', async () => {
    const a = await user();
    const tx = await buy(a, 'skin.test-b');
    await revoke(h.db, 'web', tx, 'chargeback', T0);
    await buy(a, 'skin.test-b');
    expect(await refundedItems(h.db, a, at(1000))).toEqual([]);
    await grant(
      h.db,
      { userId: a, itemId: 'title.x', source: 'grant', platform: 'server', transactionId: 'g1' },
      T0,
    );
    await revoke(h.db, 'server', 'g1', 'refunded', T0);
    expect(await refundedItems(h.db, a, at(1000))).toEqual([]);
  });
});
