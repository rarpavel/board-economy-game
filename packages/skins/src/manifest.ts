/**
 * Skin manifest (engine-draft v9 §8; spec §15 D26, D92, D95, D198, D203, D204, D247; texts-v1 §9.1; issue #77). A
 * skin is texts and assets by id: no numbers, no rules. The board shape (32 cells, groups A–F, 20 cards, 6 roles)
 * is repeated here as constants because `skins` imports nothing; `server/src/skins-compat.test.ts` checks them
 * against the engine.
 */
import { z } from 'zod';

export const CELL_COUNT = 32;
export const GROUP_IDS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;
export const ROLE_IDS = [
  'builder',
  'negotiator',
  'auctioneer',
  'logist',
  'financier',
  'traveler',
] as const;
export const CARD_IDS = [
  ...Array.from({ length: 14 }, (_, i) => String(i + 1)),
  'G1',
  'G2',
  'G3',
  'G4',
  'G5',
  'G6',
] as const;
/** texts-v1 §9.1: cards with a choice have both options; lasting ones have a badge. */
export const CHOICE_CARDS: readonly string[] = ['2', '5', '7', '11', '14'];
export const LASTING_CARDS: readonly string[] = ['8', 'G1', 'G2', 'G4', 'G5'];
/** texts-v1 §9.1 «Значення terms»: exactly these 10 keys. */
export const TERM_KEYS = [
  'term.start',
  'term.jail',
  'term.fair',
  'term.goToJail',
  'term.event',
  'term.deck',
  'term.pass',
  'term.tax',
  'term.property',
  'term.islandEvent',
] as const;
/** spec §12 «Мови»: UK by default, EN second. */
export const LOCALES = ['uk', 'en'] as const;
/** D95, D161: the name on a cell, in banners and toasts. */
export const SHORT_NAME_MAX = 14;

/** A file under the pack's `assets/`, by relative path; raster art is WebP, UI icons SVG (#77 decision 4). */
export const AssetId = z
  .string()
  .regex(/^[a-z0-9][a-z0-9/_-]*\.(webp|svg)$/, 'asset id: lower-case path ending in .webp or .svg')
  .refine((s) => !s.includes('..') && !s.includes('//'), 'asset id: no .. or empty segments');

const Text = z.string().min(1).max(400);
const ShortName = z
  .string()
  .min(1)
  .refine(
    (s) => [...s].length <= SHORT_NAME_MAX,
    `short name: at most ${SHORT_NAME_MAX} characters`,
  );
const Colour = z.string().regex(/^#[0-9a-f]{6}$/i, 'colour: #rrggbb');

/** D95: who checked the name, when, and the result; `pending` only in a draft pack. */
const NameCheck = z.strictObject({
  source: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$|^pending$/),
  result: z.string().min(1),
});

const Cell = z.strictObject({
  name: Text,
  shortName: ShortName,
  a11y: Text,
  asset: AssetId,
  upgradeAssets: z.tuple([AssetId, AssetId, AssetId]).optional(),
  silhouette: AssetId,
  nameCheck: NameCheck,
});

const Card = z.strictObject({
  title: Text,
  text: Text,
  art: AssetId,
  opt1: Text.optional(),
  opt2: Text.optional(),
  badge: Text.optional(),
});

const strictRecord = <K extends string, V extends z.ZodType>(keys: readonly K[], value: V) =>
  z.strictObject(Object.fromEntries(keys.map((k) => [k, value])) as Record<K, V>);

const CELL_KEYS = Array.from({ length: CELL_COUNT }, (_, i) => String(i));

/** Every text key a manifest defines (texts-v1 §9.1 names), so `locales` can only translate those. */
export function textKeys(): Set<string> {
  const keys = new Set<string>(TERM_KEYS);
  for (const c of CELL_KEYS) for (const s of ['', '.short', '.a11y']) keys.add(`cell.${c}${s}`);
  for (const g of GROUP_IDS) keys.add(`group.${g}`).add(`group.${g}.badge`);
  for (const id of CARD_IDS)
    for (const f of ['title', 'text', 'opt1', 'opt2', 'badge']) keys.add(`card.${id}.${f}`);
  for (const r of ROLE_IDS) keys.add(`role.${r}.character`).add(`role.${r}.line`);
  keys.add('role.traveler.desc').add('role.traveler.hint');
  for (const n of [1, 2, 3]) keys.add(`stage.${n}`);
  return keys;
}

const LocaleTable = z.record(z.string(), Text).superRefine((table, ctx) => {
  const known = textKeys();
  for (const k of Object.keys(table)) {
    if (!known.has(k))
      ctx.addIssue({ code: 'custom', path: [k], message: `unknown text key ${k}` });
  }
});

const Sha256 = z.string().regex(/^[0-9a-f]{64}$/);
/** A path under `dist/<skinId>/<version>/`, with the content hash in the name. */
const OutputPath = z
  .string()
  .regex(/^[a-z0-9][a-z0-9/_.-]*\.(webp|svg|json)$/)
  .refine((s) => !s.includes('..') && !s.includes('//'), 'output path: no .. or empty segments');
const Frame = z.strictObject({
  x: z.int().nonnegative(),
  y: z.int().nonnegative(),
  w: z.int().positive(),
  h: z.int().positive(),
});
const BuildOutput = z.strictObject({
  /** Every output file but manifest.json: SHA-256 and size (D92). */
  files: z.record(OutputPath, z.strictObject({ sha256: Sha256, bytes: z.int().nonnegative() })),
  /** Asset id → output file; atlas members also name their sheet JSON and frame. */
  assets: z.record(
    AssetId,
    z.strictObject({ file: OutputPath, sheet: OutputPath.optional(), frame: Frame.optional() }),
  ),
});
export const SkinManifest = z
  .strictObject({
    id: z.string().regex(/^[a-z][a-z0-9-]{1,31}$/),
    version: z.string().regex(/^\d+\.\d+\.\d+$/),
    /** Core ruleset the texts were written for, e.g. 'core-v9'; CI checks the major against the engine. */
    coreRuleset: z.string().regex(/^core-v\d+$/),
    /** #77 decision 3: a stage B pack may keep keys as texts and placeholder art; the client refuses it in production. */
    draft: z.boolean(),
    /** #84 decision 1: texts are final, some art is still a placeholder. Allowed in production until Gate C (#102). */
    artDraft: z.boolean().optional(),
    /** Asset ids the first frame needs (#77 decision 5: ≤ 5 MB with the client bundle). */
    firstFrame: z.array(AssetId).max(200),
    cells: strictRecord(CELL_KEYS, Cell),
    /** D204: «Оновлення / Розквіт / Перлина острова». */
    stageNames: z.tuple([Text, Text, Text]),
    /** Translations by text key (texts-v1 §9.1); the fields above are the UK text. */
    locales: z.strictObject({ uk: LocaleTable.optional(), en: LocaleTable.optional() }),
    terms: strictRecord(TERM_KEYS, Text),
    groups: strictRecord(GROUP_IDS, z.strictObject({ name: Text, color: Colour, icon: AssetId })),
    corners: z.strictObject({ start: Text, jail: Text, fair: Text, goToJail: Text }),
    cards: strictRecord(CARD_IDS, Card),
    roles: strictRecord(
      ROLE_IDS,
      z.strictObject({ characterName: Text, portrait: AssetId, toastLine: Text }),
    ),
    /**
     * #117 decision 4 (design audit Z19): what makes a skin's board its own beyond the buildings: water around the
     * island, the shore band along the road, the ground inside it, the centre piece and an ornament in the water.
     * Without it the board keeps its grey design-token ground.
     */
    environment: z
      .strictObject({
        water: Colour,
        shore: Colour,
        ground: Colour,
        centre: AssetId,
        ornament: AssetId,
        /**
         * What lies around the island: open water (the default), a starry sky the plateau floats in, or the deep: the
         * island is a sea bed, with light falling through the water and bubbles instead of waves.
         */
        surround: z.enum(['sea', 'sky', 'deep']).optional(),
      })
      .optional(),
    /**
     * З963: the field outside a match. `still`: the built-up board on open water (1440×920), for the hub, «Скіни» and the
     * picture of a result; `thumb`: its 400×250 cut for the field picker; `drift`: what floats around it where boats and
     * clouds do not belong. The client asks for these files by name (client/src/skin/hubArt.ts), before any manifest.
     */
    hub: z
      .strictObject({
        still: z.literal('hub/still.webp'),
        thumb: z.literal('hub/thumb.webp'),
        drift: z
          .strictObject({ near: z.literal('hub/near.webp'), high: z.literal('hub/high.webp') })
          .optional(),
      })
      .optional(),
    /** T1: the Ukrainian skin has none (a coin mark only). */
    currency: z.strictObject({ name: Text, symbol: z.string().min(1).max(4) }).optional(),
    /** Written by the build (#77 decision 4): hashed output files and where each asset ended up. */
    output: BuildOutput.optional(),
    /** D92: written by the build (#77 decision 6); absent in the source pack. */
    integrity: z
      .strictObject({
        sha256: Sha256,
        signature: z.string().min(1),
      })
      .optional(),
    legal: z.strictObject({
      /** Origin per asset (human edit log for AI art). */
      sources: z.array(z.string().min(1)),
      permissions: z.array(z.string().min(1)),
    }),
  })
  .superRefine((m, ctx) => {
    for (const id of CARD_IDS) {
      const c = m.cards[id];
      if (c === undefined) continue;
      if (CHOICE_CARDS.includes(id) && (c.opt1 === undefined || c.opt2 === undefined))
        ctx.addIssue({
          code: 'custom',
          path: ['cards', id],
          message: 'choice card needs opt1 and opt2',
        });
      if (LASTING_CARDS.includes(id) && c.badge === undefined)
        ctx.addIssue({
          code: 'custom',
          path: ['cards', id, 'badge'],
          message: 'lasting card needs a badge',
        });
    }
    // texts-v1 §9.1: the corner terms carry the same values as `corners`.
    const corners = {
      start: 'term.start',
      jail: 'term.jail',
      fair: 'term.fair',
      goToJail: 'term.goToJail',
    } as const;
    for (const [k, term] of Object.entries(corners) as [
      keyof typeof corners,
      (typeof TERM_KEYS)[number],
    ][]) {
      if (m.terms[term] !== m.corners[k])
        ctx.addIssue({ code: 'custom', path: ['terms', term], message: `must equal corners.${k}` });
    }
    if (!m.draft) {
      // #77 decision 3: a release pack has every text in every locale and every name checked.
      const keys = textKeys();
      for (const loc of LOCALES) {
        const table = m.locales[loc] ?? {};
        if (loc === 'uk') continue;
        for (const k of keys) {
          const optional =
            k.endsWith('.opt1') ||
            k.endsWith('.opt2') ||
            k.endsWith('.badge') ||
            k.startsWith('role.traveler.');
          if (!optional && table[k] === undefined)
            ctx.addIssue({
              code: 'custom',
              path: ['locales', loc, k],
              message: 'missing translation',
            });
        }
      }
      for (const [c, cell] of Object.entries(m.cells)) {
        if (cell.nameCheck.date === 'pending')
          ctx.addIssue({
            code: 'custom',
            path: ['cells', c, 'nameCheck'],
            message: 'name check pending',
          });
      }
    }
  });
export type SkinManifest = z.infer<typeof SkinManifest>;

/** Every asset id a manifest references, sorted, without repeats. */
export function referencedAssets(m: SkinManifest): string[] {
  const out = new Set<string>(m.firstFrame);
  for (const c of Object.values(m.cells)) {
    out.add(c.asset).add(c.silhouette);
    for (const u of c.upgradeAssets ?? []) out.add(u);
  }
  for (const g of Object.values(m.groups)) out.add(g.icon);
  for (const c of Object.values(m.cards)) out.add(c.art);
  for (const r of Object.values(m.roles)) out.add(r.portrait);
  if (m.environment !== undefined) out.add(m.environment.centre).add(m.environment.ornament);
  if (m.hub !== undefined) {
    out.add(m.hub.still).add(m.hub.thumb);
    if (m.hub.drift !== undefined) out.add(m.hub.drift.near).add(m.hub.drift.high);
  }
  return [...out].sort();
}

/**
 * #77 asset check: every referenced asset exists, no file is unreferenced, only WebP and SVG. `files` are the paths
 * under `assets/`. Returns readable problems; empty = fine.
 */
export function assetProblems(m: SkinManifest, files: readonly string[]): string[] {
  const problems: string[] = [];
  const have = new Set(files);
  const used = new Set(referencedAssets(m));
  for (const id of used) if (!have.has(id)) problems.push(`missing asset ${id}`);
  for (const f of files) {
    if (!/\.(webp|svg)$/.test(f)) problems.push(`not WebP or SVG: ${f}`);
    else if (!used.has(f)) problems.push(`unreferenced asset ${f}`);
  }
  for (const id of m.firstFrame)
    if (!have.has(id)) problems.push(`first frame asset missing: ${id}`);
  return problems;
}

/** Readable `path: message` lines of a failed parse. */
export function manifestErrors(input: unknown): string[] {
  const r = SkinManifest.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
}
