/** #119 on Postgres: entitlements constraints, revoke, wants, trials and tokens, showcase offer, merge and delete. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl, type DbHandle } from '../db/client.ts';
import { migrateDb } from '../db/migrate.ts';
import { entitlements, skinTrials, skinWants, users } from '../db/schema.ts';
import { deleteUsersIn } from '../accounts/delete.ts';
import { mergeGuestInto } from '../accounts/merge.ts';
import { RULES } from '../retention/rules.ts';
import { catalogueOf, SHOP_ITEMS, type ShopItem } from './catalogue.ts';
import {
  grant,
  issueTrial,
  ownedItems,
  owns,
  revoke,
  takeShowcaseOffer,
  useTrial,
  want,
  wantedItems,
} from './entitlements.ts';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const T0 = new Date('2027-03-01T12:00:00Z');
const at = (ms: number): Date => new Date(T0.getTime() + ms);
const PAID: ShopItem = { id: 'skin.test-paid', class: 'skin', free: false, price: { tier: 't1' } };
const OTHER: ShopItem = {
  id: 'skin.test-other',
  class: 'skin',
  free: false,
  price: { tier: 't1' },
};
const catalogue = catalogueOf([...SHOP_ITEMS, PAID, OTHER]);

let h: DbHandle;
beforeAll(async () => {
  h = connect(databaseUrl());
  await migrateDb(h.db);
});
afterAll(async () => {
  await h.close();
});

async function user(opts: { anonymous?: boolean; timeZone?: string } = {}): Promise<string> {
  const id = randomUUID();
  await h.db.insert(users).values({
    id,
    name: 'p',
    email: `${id}@example.invalid`,
    nick: `p${id.slice(0, 4)}`,
    isAnonymous: opts.anonymous ?? false,
    ...(opts.timeZone === undefined ? {} : { timeZone: opts.timeZone }),
  });
  return id;
}

describe('entitlements (decision 1)', () => {
  it('a duplicate active item is refused; the same store transaction twice is refused', async () => {
    const a = await user();
    const b = await user();
    const tx = `txn-${randomUUID()}`;
    const buy = {
      itemId: PAID.id,
      source: 'purchase',
      platform: 'web',
      transactionId: tx,
    } as const;
    expect(await grant(h.db, { ...buy, userId: a }, T0)).toBe('granted');
    expect(await grant(h.db, { ...buy, userId: a, transactionId: `${tx}-2` }, T0)).toBe('owned');
    expect(await grant(h.db, { ...buy, userId: b }, T0)).toBe('duplicate');
    expect(await ownedItems(h.db, a)).toEqual([PAID.id]);
    expect(await owns(h.db, catalogue, a, PAID.id)).toBe(true);
    expect(await owns(h.db, catalogue, b, 'skin.ua')).toBe(true);
    expect(await owns(h.db, catalogue, b, PAID.id)).toBe(false);
  });

  it('revoke sets the status and keeps the row; the item can be bought again', async () => {
    const a = await user();
    const tx = `txn-${randomUUID()}`;
    await grant(
      h.db,
      { userId: a, itemId: PAID.id, source: 'purchase', platform: 'web', transactionId: tx },
      T0,
    );
    expect(await revoke(h.db, 'web', tx, 'refund', at(DAY))).toBe(true);
    expect(await revoke(h.db, 'web', tx, 'refund', at(DAY))).toBe(false);
    const rows = await h.db.select().from(entitlements).where(eq(entitlements.userId, a));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'revoked', revokeReason: 'refund' });
    expect(await owns(h.db, catalogue, a, PAID.id)).toBe(false);
    expect(
      await grant(h.db, { userId: a, itemId: PAID.id, source: 'grant', platform: 'server' }, T0),
    ).toBe('granted');
  });

  it('a reward grant is idempotent (no transaction id)', async () => {
    const a = await user();
    const reward = { userId: a, itemId: OTHER.id, source: 'level', platform: 'server' } as const;
    expect(await grant(h.db, reward, T0)).toBe('granted');
    expect(await grant(h.db, reward, T0)).toBe('owned');
  });
});

describe('«Хочу цей скін» (decision 4)', () => {
  it('idempotent row, readable from another device; owned and unknown items refused', async () => {
    const a = await user();
    expect(await want(h.db, catalogue, a, PAID.id, T0)).toBe('wanted');
    expect(await want(h.db, catalogue, a, PAID.id, at(MIN))).toBe('wanted');
    expect(await wantedItems(h.db, a)).toEqual([PAID.id]);
    expect(await want(h.db, catalogue, a, 'skin.ua', T0)).toBe('owned');
    expect(await want(h.db, catalogue, a, 'skin.nope', T0)).toBe('unknown');
  });
});

describe('trials (decision 6)', () => {
  it('3 per skin per local day, the 4th refused; the next local day opens again', async () => {
    const a = await user({ timeZone: 'Europe/Kyiv' });
    for (let i = 0; i < 3; i++) {
      const t = await issueTrial(h.db, catalogue, a, PAID.id, at(i * MIN));
      expect(t).toMatchObject({ left: 2 - i });
    }
    expect(await issueTrial(h.db, catalogue, a, PAID.id, at(5 * MIN))).toEqual({
      refused: 'limit',
    });
    expect(await issueTrial(h.db, catalogue, a, OTHER.id, at(5 * MIN))).toMatchObject({ left: 2 });
    // T0 = 14:00 in Kyiv; 10 hours later it is the next local day.
    expect(await issueTrial(h.db, catalogue, a, PAID.id, at(10 * 60 * MIN))).toMatchObject({
      left: 2,
    });
  });

  it('owned or unknown skins get no token', async () => {
    const a = await user();
    expect(await issueTrial(h.db, catalogue, a, 'skin.ua', T0)).toEqual({ refused: 'owned' });
    expect(await issueTrial(h.db, catalogue, a, 'skin.nope', T0)).toEqual({ refused: 'unknown' });
  });

  it('the token is single use, for this user and item only, and expires', async () => {
    const a = await user();
    const b = await user();
    const t = await issueTrial(h.db, catalogue, a, PAID.id, T0);
    if (!('token' in t)) throw new Error('no token');
    expect(await useTrial(h.db, b, PAID.id, t.token, T0)).toBe(false);
    expect(await useTrial(h.db, a, OTHER.id, t.token, T0)).toBe(false);
    expect(await useTrial(h.db, a, PAID.id, 'wrong', T0)).toBe(false);
    expect(await useTrial(h.db, a, PAID.id, t.token, at(MIN))).toBe(true);
    expect(await useTrial(h.db, a, PAID.id, t.token, at(2 * MIN))).toBe(false);
    const late = await issueTrial(h.db, catalogue, a, PAID.id, T0);
    if (!('token' in late)) throw new Error('no token');
    expect(await useTrial(h.db, a, PAID.id, late.token, at(11 * MIN))).toBe(false);
  });
});

describe('showcase offer (decision 5)', () => {
  it('at most once a week', async () => {
    const a = await user();
    expect(await takeShowcaseOffer(h.db, a, T0)).toBe(true);
    expect(await takeShowcaseOffer(h.db, a, at(6 * DAY))).toBe(false);
    expect(await takeShowcaseOffer(h.db, a, at(7 * DAY + MIN))).toBe(true);
  });
});

describe('merge, delete, retention (decision 8)', () => {
  it('merge: entitlements union by item, wants union, trials the higher count', async () => {
    const account = await user();
    const guest = await user({ anonymous: true });
    await grant(h.db, { userId: guest, itemId: PAID.id, source: 'level', platform: 'server' }, T0);
    await grant(h.db, { userId: guest, itemId: OTHER.id, source: 'level', platform: 'server' }, T0);
    await grant(
      h.db,
      { userId: account, itemId: OTHER.id, source: 'achievement', platform: 'server' },
      T0,
    );
    await want(h.db, catalogue, guest, 'skin.test-x', T0); // unknown: ignored
    await h.db.insert(skinWants).values({ userId: guest, itemId: 'skin.future', createdAt: T0 });
    await h.db.insert(skinTrials).values([
      { userId: guest, itemId: PAID.id, day: '2027-03-01', count: 2 },
      { userId: account, itemId: PAID.id, day: '2027-03-01', count: 1 },
    ]);
    await takeShowcaseOffer(h.db, guest, T0);
    expect(await mergeGuestInto(h.db, guest, account)).toBe('merged');
    expect(await takeShowcaseOffer(h.db, account, at(DAY))).toBe(false);
    expect(await ownedItems(h.db, account)).toEqual([OTHER.id, PAID.id]);
    const other = await h.db.select().from(entitlements).where(eq(entitlements.userId, account));
    expect(other.find((r) => r.itemId === OTHER.id)?.source).toBe('achievement');
    expect(await wantedItems(h.db, account)).toEqual(['skin.future']);
    const [trial] = await h.db.select().from(skinTrials).where(eq(skinTrials.userId, account));
    expect(trial?.count).toBe(2);
  });

  it('delete: entitlements, wants and trials go', async () => {
    const a = await user();
    await grant(h.db, { userId: a, itemId: PAID.id, source: 'grant', platform: 'server' }, T0);
    await want(h.db, catalogue, a, OTHER.id, T0);
    await issueTrial(h.db, catalogue, a, OTHER.id, T0);
    await h.db.transaction((tx) => deleteUsersIn(tx, [a]));
    expect(await ownedItems(h.db, a)).toEqual([]);
    expect(await wantedItems(h.db, a)).toEqual([]);
    expect(await h.db.select().from(skinTrials).where(eq(skinTrials.userId, a))).toEqual([]);
  });

  it('retention: trial counters go 2 days later', async () => {
    const rule = RULES.find((r) => r.name === 'oldSkinTrials');
    if (rule === undefined) throw new Error('rule missing');
    const a = await user();
    await issueTrial(h.db, catalogue, a, PAID.id, T0);
    await rule.deleteBatch(h.db, at(DAY), 10_000);
    expect(await h.db.select().from(skinTrials).where(eq(skinTrials.userId, a))).toHaveLength(1);
    await rule.deleteBatch(h.db, at(3 * DAY), 10_000);
    expect(await h.db.select().from(skinTrials).where(eq(skinTrials.userId, a))).toEqual([]);
  });
});
