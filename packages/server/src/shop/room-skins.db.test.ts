/** #117 decision 5, #119 decision 6 on Postgres: which skin a host may give the room, and the trial token. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { users } from '../db/schema.ts';
import { catalogueOf, SHOP_ITEMS, type ShopItem } from './catalogue.ts';
import { grant, issueTrial } from './entitlements.ts';
import { roomSkins } from './room-skins.ts';

const T0 = new Date('2027-03-01T12:00:00Z');
const PAID: ShopItem = { id: 'skin.room-paid', class: 'skin', free: false, price: { tier: 't1' } };
const catalogue = catalogueOf([...SHOP_ITEMS, PAID]);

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
  });
  return id;
}

describe('room skins', () => {
  it('base skins for everyone, a paid one when owned, nothing outside the skins', async () => {
    const skins = roomSkins(h.db, catalogue);
    const a = await user();
    expect(await skins.check(a, 'skin.ua', undefined, T0)).toBe('owned');
    expect(await skins.check(null, 'skin.island', undefined, T0)).toBe('owned');
    expect(await skins.check(a, PAID.id, undefined, T0)).toBe('refused');
    expect(await skins.check(a, 'skin.nope', undefined, T0)).toBe('refused');
    expect(await skins.check(null, PAID.id, undefined, T0)).toBe('refused');
    await grant(
      h.db,
      {
        userId: a,
        itemId: PAID.id,
        source: 'purchase',
        platform: 'web',
        transactionId: randomUUID(),
      },
      T0,
    );
    expect(await skins.check(a, PAID.id, undefined, T0)).toBe('owned');
  });

  it('a trial token of this user and skin is accepted once', async () => {
    const skins = roomSkins(h.db, catalogue);
    const a = await user();
    const b = await user();
    const t = await issueTrial(h.db, catalogue, a, PAID.id, T0);
    if (!('token' in t)) throw new Error('no token');
    expect(await skins.check(b, PAID.id, t.token, T0)).toBe('refused');
    expect(await skins.check(a, PAID.id, t.token, T0)).toBe('trial');
    expect(await skins.check(a, PAID.id, t.token, T0)).toBe('refused');
  });

  it('without a DB only the base skins', async () => {
    const skins = roomSkins(null, catalogue);
    expect(await skins.check('u', 'skin.ua', undefined, T0)).toBe('owned');
    expect(await skins.check('u', PAID.id, 'abcdefghijklmnopqrstuvwxyz', T0)).toBe('refused');
  });
});
