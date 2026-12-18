/**
 * Issue 117 decision 4: a skin with its own board (`environment`) brings its group accents (`manifest.groups[G].color`)
 * to the match screen, so decision cards and badges match its board rings. A pack without one (the ua pack) keeps the
 * design-token board and colours, which passed the D172 contrast audit; its manifest colours did not (F is 2.1:1).
 */
import type { CSSProperties } from 'react';
import { GROUP_IDS, type SkinManifest } from '@rollisle/skins';

/** The pack's group colours when it draws its own board; null keeps the design tokens. */
export function skinGroups(skin: SkinManifest | null): SkinManifest['groups'] | null {
  return skin === null || skin.environment === undefined ? null : skin.groups;
}

/** CSS custom properties `--group-a`…`--group-f` from the pack; none without its own board (tokens.css stays). */
export function skinGroupVars(skin: SkinManifest | null): CSSProperties | undefined {
  const groups = skinGroups(skin);
  if (groups === null) return undefined;
  const vars: Record<string, string> = {};
  for (const g of GROUP_IDS) vars[`--group-${g.toLowerCase()}`] = groups[g].color;
  return vars as CSSProperties;
}

/** `#rrggbb` → the number PixiJS takes. */
export function hexNumber(hex: string): number {
  return Number.parseInt(hex.slice(1), 16);
}
