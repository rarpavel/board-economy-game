/**
 * Buy card (#92 part c, mockup M04s): what the card shows for a free cell, from the rules config (numbers) and the skin
 * pack (names). Without a pack the card falls back to the cell number, like the rest of the grey client.
 */
import type { SkinManifest } from '@rollisle/skins';
import type { Config } from '../board/model.ts';
import type { Locale } from '../i18n/i18n.ts';

export interface BuyCardModel {
  readonly cell: number;
  /** Skin name of the cell, or null before a pack is loaded. */
  readonly name: string | null;
  /** Group id `A`…`F`, or null for infrastructure. */
  readonly group: string | null;
  readonly groupName: string | null;
  readonly price: number;
  /** Price of one level; null for infrastructure (no levels). */
  readonly levelPrice: number | null;
  /** Rent with no levels, then at levels 1–3 (property); by infrastructure count 1–4 (infrastructure). */
  readonly rents: readonly number[];
  /** Skin names of levels 1–3, or null before a pack is loaded. */
  readonly stageNames: readonly string[] | null;
}

/** A skin text in the viewer's locale: the pack's translation, else its UK text (texts-v1 §9.1). */
function skinText(skin: SkinManifest, locale: Locale, key: string, uk: string): string {
  return skin.locales[locale]?.[key] ?? uk;
}

export function buyCardModel(
  config: Config,
  cell: number,
  skin: SkinManifest | null,
  locale: Locale,
): BuyCardModel | null {
  const def = config.board[cell];
  const name = skinCellName(skin, cell, locale);
  if (def?.kind === 'property') {
    const g = config.groups[def.group];
    return {
      cell,
      name,
      group: def.group,
      groupName:
        skin === null
          ? null
          : skinText(skin, locale, `group.${def.group}`, skin.groups[def.group].name),
      price: g.price,
      levelPrice: g.levelPrice,
      rents: [g.baseRent, ...config.levelRentMultipliers.map((m) => g.baseRent * m)],
      stageNames:
        skin === null
          ? null
          : skin.stageNames.map((uk, i) => skinText(skin, locale, `stage.${i + 1}`, uk)),
    };
  }
  if (def?.kind === 'infra') {
    return {
      cell,
      name,
      group: null,
      groupName: null,
      price: config.infra.price,
      levelPrice: null,
      rents: config.infra.rentByCount,
      stageNames: null,
    };
  }
  return null;
}

/** A cell's skin name in the viewer's locale, or null before a pack is loaded. */
export function skinCellName(
  skin: SkinManifest | null,
  cell: number,
  locale: Locale,
): string | null {
  const c = skin?.cells[String(cell)];
  return skin === null || c === undefined ? null : skinText(skin, locale, `cell.${cell}`, c.name);
}

/** A cell's short name for the board (≤ 14 characters, texts-v1 §5.2), or null before a pack is loaded. */
export function skinCellShortName(
  skin: SkinManifest | null,
  cell: number,
  locale: Locale,
): string | null {
  const c = skin?.cells[String(cell)];
  return skin === null || c === undefined
    ? null
    : skinText(skin, locale, `cell.${cell}.short`, c.shortName);
}
