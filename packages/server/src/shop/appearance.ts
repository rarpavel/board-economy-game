/**
 * #112 decision 4 (D182): «Профіль → Вигляд». A slot takes an owned item of its class (an entitlement, or a base
 * item everyone has) or null. Cosmetics are profile data and never reach the engine or the journal.
 */
import { APPEARANCE_SLOTS, type AppearanceSlot } from '@rollisle/skins';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { userAppearance } from '../db/schema.ts';
import type { Catalogue } from './catalogue.ts';
import { ownedItems, owns } from './entitlements.ts';

export type Appearance = Readonly<Partial<Record<AppearanceSlot, string>>>;

const COLUMN = {
  frame: 'frameId',
  title: 'titleId',
  pawnColor: 'pawnColorId',
  diceMaterial: 'diceId',
  pawnSet: 'pawnSetId',
} as const satisfies Record<AppearanceSlot, keyof typeof userAppearance.$inferSelect>;

/** What the user wears; an item they no longer own (a refunded purchase) reads as not worn. */
export async function appearanceOf(
  db: Db,
  catalogue: Catalogue,
  userId: string,
): Promise<Appearance> {
  const [row] = await db.select().from(userAppearance).where(eq(userAppearance.userId, userId));
  const out: Partial<Record<AppearanceSlot, string>> = {};
  if (row === undefined) return out;
  const owned = new Set(await ownedItems(db, userId));
  for (const slot of APPEARANCE_SLOTS) {
    const v = row[COLUMN[slot]];
    if (v !== null && (catalogue.get(v)?.free === true || owned.has(v))) out[slot] = v;
  }
  return out;
}

export type EquipResult = 'ok' | 'notOwned' | 'wrongSlot';

export async function equip(
  db: Db,
  catalogue: Catalogue,
  userId: string,
  slot: AppearanceSlot,
  itemId: string | null,
  now: Date,
): Promise<EquipResult> {
  if (itemId !== null) {
    const item = catalogue.get(itemId);
    if (item?.class !== slot) return 'wrongSlot';
    if (!(await owns(db, catalogue, userId, itemId))) return 'notOwned';
  }
  const set = { [COLUMN[slot]]: itemId, updatedAt: now };
  await db
    .insert(userAppearance)
    .values({ userId, ...set })
    .onConflictDoUpdate({ target: userAppearance.userId, set });
  return 'ok';
}
