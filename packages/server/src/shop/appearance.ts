/**
 * #112 decision 4 (D182): «Профіль → Вигляд». A slot takes an owned item of its class (an entitlement, or a base
 * item everyone has) or null. Cosmetics are profile data and never reach the engine or the journal.
 */
import type { EventProps } from '@rollisle/protocol';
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

/** texts-v1 §10 `cosmetic_equip.slot`: the four tabs of «Профіль → Вигляд» (pawn sets are chosen in «Скіни»). */
const EVENT_SLOT = {
  frame: 'frame',
  title: 'title',
  pawnColor: 'color',
  diceMaterial: 'dice',
} as const satisfies Partial<Record<AppearanceSlot, EventProps<'cosmetic_equip'>['slot']>>;

/**
 * #112 decision 4: the `cosmetic_equip` event of an equip, or null where texts-v1 §10 has none (the standard look,
 * a pawn set). `item_id` names the item by the event's slot (`color.mint`, `dice.oak`), since the analytics id
 * pattern takes no capitals.
 */
export function equipEvent(
  slot: AppearanceSlot,
  itemId: string | null,
): EventProps<'cosmetic_equip'> | null {
  if (itemId === null || slot === 'pawnSet') return null;
  const event = EVENT_SLOT[slot];
  const slug = itemId.slice(itemId.indexOf('.') + 1);
  return { slot: event, item_id: `${event}.${slug}` };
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
