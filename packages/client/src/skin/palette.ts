/**
 * Issue 117 decision 4: a skin's group accents (`manifest.groups[G].color`) replace the design-token group colours on the
 * match screen, so decision cards and badges match the board rings of the room's skin.
 */
import type { CSSProperties } from 'react';
import { GROUP_IDS, type SkinManifest } from '@rollisle/skins';

/** CSS custom properties `--group-a`…`--group-f` from the pack; none without a pack (tokens.css stays). */
export function skinGroupVars(skin: SkinManifest | null): CSSProperties | undefined {
  if (skin === null) return undefined;
  const vars: Record<string, string> = {};
  for (const g of GROUP_IDS) vars[`--group-${g.toLowerCase()}`] = skin.groups[g].color;
  return vars as CSSProperties;
}

/** `#rrggbb` → the number PixiJS takes. */
export function hexNumber(hex: string): number {
  return Number.parseInt(hex.slice(1), 16);
}
