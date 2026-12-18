/** #112 on Postgres: level rewards granted once, equip rules, merge and delete. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { entitlements, userAppearance, userProgress, users } from '../db/schema.ts';
import { deleteUsersIn } from '../accounts/delete.ts';
import { mergeGuestInto } from '../accounts/merge.ts';
import { xpForLevel } from '../meta/levels.ts';
import { catalogueOf, SHOP_ITEMS } from './catalogue.ts';
import { appearanceOf, equip } from './appearance.ts';
import { grant, ownedItems } from './entitlements.ts';
import { grantLevelRewards } from './rewards.ts';

const T0 = new Date('2027-03-01T12:00:00Z');
const catalogue = catalogueOf(SHOP_ITEMS);

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(anonymous = false): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: 'p',
    isAnonymous: anonymous,
  });
  return id;
}

const rows = async (id: string) =>
  h.db.select().from(entitlements).where(eq(entitlements.userId, id));

describe('level rewards (decision 3)', () => {
  it('level 1 → 11 grants the 9 items of levels 2–10; a rerun grants nothing', async () => {
    const a = await user();
    expect(await grantLevelRewards(h.db, a, 1)).toBe(0);
    expect(await grantLevelRewards(h.db, a, 11)).toBe(9);
    expect(await grantLevelRewards(h.db, a, 11)).toBe(0);
    const r = await rows(a);
    expect(r).toHaveLength(9);
    expect(r.every((e) => e.source === 'level' && e.platform === 'server')).toBe(true);
    expect((await ownedItems(h.db, a)).sort()).toContain('title.housewarming');
  });

  it('reaching 30 leaves 20 rows for the 19 rewards', async () => {
    const a = await user();
    await grantLevelRewards(h.db, a, 5);
    expect(await grantLevelRewards(h.db, a, 30)).toBe(16);
    expect(await rows(a)).toHaveLength(20);
  });
});

describe('equip (decision 4)', () => {
  it('owned accepted, foreign refused, base always allowed, wrong slot refused, null resets', async () => {
    const a = await user();
    await grantLevelRewards(h.db, a, 4);
    expect(await equip(h.db, catalogue, a, 'frame', 'frame.first-shore', T0)).toBe('ok');
    expect(await equip(h.db, catalogue, a, 'title', 'title.housewarming', T0)).toBe('ok');
    expect(await equip(h.db, catalogue, a, 'frame', 'frame.rope', T0)).toBe('notOwned');
    expect(await equip(h.db, catalogue, a, 'pawnSet', 'pawnSet.base', T0)).toBe('ok');
    expect(await equip(h.db, catalogue, a, 'title', 'frame.first-shore', T0)).toBe('wrongSlot');
    expect(await equip(h.db, catalogue, a, 'frame', 'skin.ua', T0)).toBe('wrongSlot');
    expect(await equip(h.db, catalogue, a, 'frame', 'frame.nope', T0)).toBe('wrongSlot');
    expect(await appearanceOf(h.db, a)).toEqual({
      frame: 'frame.first-shore',
      title: 'title.housewarming',
      pawnSet: 'pawnSet.base',
    });
    expect(await equip(h.db, catalogue, a, 'title', null, T0)).toBe('ok');
    expect(await appearanceOf(h.db, a)).toEqual({
      frame: 'frame.first-shore',
      pawnSet: 'pawnSet.base',
    });
  });

  it('a revoked purchase cannot be equipped', async () => {
    const a = await user();
    await grant(h.db, { userId: a, itemId: 'frame.rope', source: 'grant', platform: 'server' }, T0);
    expect(await equip(h.db, catalogue, a, 'frame', 'frame.rope', T0)).toBe('ok');
    await h.db
      .update(entitlements)
      .set({ status: 'revoked', revokedAt: T0 })
      .where(eq(entitlements.userId, a));
    expect(await equip(h.db, catalogue, a, 'frame', 'frame.rope', T0)).toBe('notOwned');
  });
});

describe('merge and delete (decision 7)', () => {
  it('a level reached through the guest XP brings its rewards; appearance stays the account’s', async () => {
    const account = await user();
    const guest = await user(true);
    await equip(h.db, catalogue, account, 'pawnSet', 'pawnSet.base', T0);
    await h.db.insert(userProgress).values({ userId: guest, xpTotal: xpForLevel(4), level: 4 });
    await grantLevelRewards(h.db, guest, 4);
    await equip(h.db, catalogue, guest, 'title', 'title.housewarming', T0);
    expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
    expect(await rows(account)).toHaveLength(3);
    expect(await appearanceOf(h.db, account)).toEqual({ pawnSet: 'pawnSet.base' });
  });

  it('delete removes the appearance', async () => {
    const a = await user();
    await equip(h.db, catalogue, a, 'pawnSet', 'pawnSet.base', T0);
    await h.db.transaction((tx) => deleteUsersIn(tx, [a]));
    expect(await h.db.select().from(userAppearance).where(eq(userAppearance.userId, a))).toEqual(
      [],
    );
  });
});
