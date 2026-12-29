/**
 * #112 decision 1, #119 decision 2: one catalogue of cosmetic items for the server (grants, ownership, equip) and
 * the client (names, art). Names are the final UK/EN texts of texts-v1 §8.3 and meta-game §3 (a test reads both
 * documents). Kept as TypeScript data rather than JSON so every package imports it without a JSON loader.
 */
import { z } from 'zod';

export const COSMETIC_CLASSES = [
  'frame',
  'title',
  'pawnColor',
  'diceMaterial',
  'pawnSet',
  'skin',
] as const;
export type CosmeticClass = (typeof COSMETIC_CLASSES)[number];

/** D182: the slots of «Профіль → Вигляд»; a skin is not worn, it is chosen per room. */
export const APPEARANCE_SLOTS = ['frame', 'title', 'pawnColor', 'diceMaterial', 'pawnSet'] as const;
export type AppearanceSlot = (typeof APPEARANCE_SLOTS)[number];

const Name = z.strictObject({ uk: z.string().min(1), en: z.string().min(1) });

export const CosmeticSource = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('level'), level: z.int().min(2).max(30) }),
  z.strictObject({ kind: z.literal('achievement'), id: z.string().regex(/^[GSCF]\d{2}$/) }),
  z.strictObject({ kind: z.literal('shop') }),
  /** Owned by everyone without a row. */
  z.strictObject({ kind: z.literal('base') }),
]);

export const CosmeticItem = z.strictObject({
  id: z.string().regex(/^[a-z][a-zA-Z]*\.[a-z0-9-]+$/),
  class: z.enum(COSMETIC_CLASSES),
  nameKey: z.string().regex(/^cosmetic\.[a-z][a-zA-Z]*\.[a-z0-9-]+$/),
  /** Final UK/EN text (texts-v1 §8); absent where the name lives elsewhere (a skin's own manifest) or is not shown. */
  name: Name.optional(),
  source: CosmeticSource,
  /** #119: price tier of the store, set later (D26); absent = not for sale. */
  price: z.strictObject({ tier: z.string().min(1) }).optional(),
});
export type CosmeticItem = z.infer<typeof CosmeticItem>;

const item = (
  cls: CosmeticClass,
  slug: string,
  uk: string | null,
  en: string | null,
  source: z.infer<typeof CosmeticSource>,
): CosmeticItem => ({
  id: `${cls}.${slug}`,
  class: cls,
  nameKey: `cosmetic.${cls}.${slug}`,
  ...(uk === null || en === null ? {} : { name: { uk, en } }),
  source,
});
const level = (n: number) => ({ kind: 'level' as const, level: n });
const base = { kind: 'base' as const };

/** #112 decision 2: the 19 level rewards (meta-game §3 with the texts-v1 §8.3 names); level 30 gives two items. */
export const LEVEL_REWARDS: readonly CosmeticItem[] = [
  item('frame', 'first-shore', 'Перший берег', 'First Shore', level(2)),
  item('pawnColor', 'mint', "М'ята", 'Mint', level(3)),
  item('title', 'housewarming', 'Новосілля', 'Housewarming', level(4)),
  item('pawnSet', 'island-crafts', 'Ремесла острова', 'Island Crafts', level(5)),
  item('pawnColor', 'moss', 'Мох', 'Moss', level(6)),
  item('frame', 'rope', 'Мотузка', 'Rope', level(7)),
  item('title', 'good-deal', 'Вдала угода', 'Good Deal', level(8)),
  item('pawnColor', 'graphite', 'Графіт', 'Graphite', level(9)),
  item('diceMaterial', 'painted-ceramic', 'Розписна кераміка', 'Painted Ceramic', level(10)),
  item('frame', 'surf', 'Прибій', 'Surf', level(12)),
  item('title', 'golden-deal', 'Золота угода', 'Golden Deal', level(14)),
  item('diceMaterial', 'oak', 'Дуб', 'Oak', level(16)),
  item('pawnColor', 'amber', 'Бурштин', 'Amber', level(18)),
  item('pawnSet', 'towers-and-lights', 'Маяки й вежі', 'Towers & Lights', level(20)),
  item('frame', 'ornament', 'Орнамент', 'Ornament', level(22)),
  item('title', 'island-time', 'Острівний час', 'Island Time', level(24)),
  item('diceMaterial', 'river-glass', 'Річкове скло', 'River Glass', level(26)),
  item('pawnColor', 'silver', 'Срібло', 'Silver', level(28)),
  item('frame', 'island-crown', 'Корона острова', 'Island Crown', level(30)),
  item('title', 'keys-to-the-island', 'Ключі від острова', 'Keys to the Island', level(30)),
];

const ach = (id: string) => ({ kind: 'achievement' as const, id });

/** #113: the reward of each of the 30 achievements, texts-v1 §8.1 (23 titles) and §8.2 (7 frames). */
export const ACHIEVEMENT_REWARDS: readonly CosmeticItem[] = [
  item('title', 'first-steps', 'Перші кроки', 'First Steps', ach('G01')),
  item('title', 'full-set', 'Повний комплект', 'Full Set', ach('G02')),
  item('frame', 'scaffolding', 'Риштовання', 'Scaffolding', ach('G03')),
  item('title', 'hammer-fall', 'Удар молотка', 'Hammer Fall', ach('G04')),
  item('frame', 'saleroom', 'Зал торгів', 'Saleroom', ach('G05')),
  item('title', 'handshake', 'По руках', 'Handshake', ach('G06')),
  item('title', 'deal-book', 'Записник угод', 'Deal Book', ach('G07')),
  item('title', 'first-victory', 'Перша перемога', 'First Victory', ach('G08')),
  item('frame', 'laurel', 'Лавр', 'Laurel', ach('G09')),
  item('title', 'clean-books', 'Без боргів', 'Clean Books', ach('G10')),
  item('title', 'double-set', 'Подвійний комплект', 'Double Set', ach('G11')),
  item('title', 'all-routes', 'Усі шляхи', 'All Routes', ach('G12')),
  item('title', 'perfect-fit', 'Вдалий збіг', 'Perfect Fit', ach('G13')),
  item('frame', 'six-faces', 'Шість облич', 'Six Faces', ach('G14')),
  item('title', 'worn-dice', 'Стерті кубики', 'Worn Dice', ach('G15')),
  item('title', 'better-together', 'Разом веселіше', 'Better Together', ach('S01')),
  item('frame', 'rematch', 'Реванш', 'Rematch', ach('S02')),
  item('title', 'open-door', 'Відчинені двері', 'Open Door', ach('S03')),
  item('title', 'full-table', 'Повний стіл', 'Full Table', ach('S04')),
  item('title', 'inner-circle', 'Коло друзів', 'Inner Circle', ach('S05')),
  item('frame', 'open-house', 'Гостинний дім', 'Open House', ach('S06')),
  item('title', 'first-lesson', 'Перший урок', 'First Lesson', ach('S07')),
  item('title', 'old-crew', 'Стара компанія', 'Old Crew', ach('S08')),
  item('title', 'first-key', 'Перший ключ', 'First Key', ach('C01')),
  item('title', 'second-key', 'Другий ключ', 'Second Key', ach('C02')),
  item('title', 'third-key', 'Третій ключ', 'Third Key', ach('C03')),
  item('title', 'fourth-key', 'Четвертий ключ', 'Fourth Key', ach('C04')),
  item('title', 'fifth-key', "П'ятий ключ", 'Fifth Key', ach('C05')),
  item('title', 'sixth-key', 'Шостий ключ', 'Sixth Key', ach('C06')),
  item('frame', 'island-map', 'Мапа острова', 'Island Map', ach('C07')),
];

/**
 * Spec §25 З910: an achievement for a match played to the end on each free field (`BASE_ITEMS` skins, in order). A new
 * free field adds its row here, its title below and its texts (`meta.ach.<id>.*`); a test fails without them.
 */
export const FIELD_ACHIEVEMENTS: readonly { readonly id: string; readonly skin: string }[] = [
  { id: 'F01', skin: 'skin.ua' },
  { id: 'F02', skin: 'skin.island' },
  { id: 'F03', skin: 'skin.fantasy' },
  { id: 'F04', skin: 'skin.space' },
  { id: 'F05', skin: 'skin.steam' },
  { id: 'F06', skin: 'skin.reef' },
];
/** Every field of the list played, and won. */
export const ALL_FIELDS_PLAYED = 'F91';
export const ALL_FIELDS_WON = 'F92';

/** З910: their rewards (docs/product/texts/z910-field-achievements.md). */
export const FIELD_REWARDS: readonly CosmeticItem[] = [
  item('title', 'sunflowers', 'Соняхи', 'Sunflowers', ach('F01')),
  item('title', 'sea-breeze', 'Морський бриз', 'Sea Breeze', ach('F02')),
  item('title', 'magic-lantern', 'Чарівний ліхтар', 'Magic Lantern', ach('F03')),
  item('title', 'comet-tail', 'Хвіст комети', 'Comet Tail', ach('F04')),
  item('title', 'copper-whistle', 'Мідний свисток', 'Copper Whistle', ach('F05')),
  item('title', 'pearl-glow', 'Перлинне сяйво', 'Pearl Glow', ach('F06')),
  item('frame', 'sails', 'Вітрила', 'Sails', ach(ALL_FIELDS_PLAYED)),
  item('frame', 'wind-rose', 'Роза вітрів', 'Wind Rose', ach(ALL_FIELDS_WON)),
];

/** The reward item of an achievement id. */
export function achievementReward(id: string): CosmeticItem | undefined {
  return [...ACHIEVEMENT_REWARDS, ...FIELD_REWARDS].find(
    (i) => i.source.kind === 'achievement' && i.source.id === id,
  );
}

/**
 * Owned by everyone: the base pawns and dice (meta-game §3: not a reward, no name of their own) and the MVP skins
 * (#119 decision 2; a skin's name is in its pack manifest). Achievement rewards (#113) join with
 * `source.kind = 'achievement'`.
 */
export const BASE_ITEMS: readonly CosmeticItem[] = [
  item('pawnSet', 'base', null, null, base),
  item('diceMaterial', 'base', null, null, base),
  item('skin', 'ua', null, null, base),
  item('skin', 'island', null, null, base),
  item('skin', 'fantasy', null, null, base),
  item('skin', 'space', null, null, base),
  item('skin', 'steam', null, null, base),
  item('skin', 'reef', null, null, base),
];

export const COSMETICS: readonly CosmeticItem[] = [
  ...BASE_ITEMS,
  ...LEVEL_REWARDS,
  ...ACHIEVEMENT_REWARDS,
  ...FIELD_REWARDS,
];

/** Items granted for reaching levels in `(from, to]`. */
export function levelRewardsBetween(from: number, to: number): CosmeticItem[] {
  return LEVEL_REWARDS.filter(
    (i) => i.source.kind === 'level' && i.source.level > from && i.source.level <= to,
  );
}

/** The appearance slot an item fills, or null (skins are chosen per room). */
export function slotOf(i: CosmeticItem): AppearanceSlot | null {
  return i.class === 'skin' ? null : i.class;
}
