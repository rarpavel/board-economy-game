/**
 * Action highlights on the island (island plan I-A1, IH10): the cells an action can take now stand out with an
 * outline in the action's colour, every other tile dims under a light veil, and a cell picked for one more level gets
 * the next level pip filled in honey ahead of time («+1»). Which cells qualify is decided by the match layer from
 * `match/manage.ts` (the same checks the property list greys by); the board only draws what it is told.
 */
import type { Graphics } from 'pixi.js';
import { colorNumber } from '../design/tokens.ts';
import type { Config } from './model.ts';
import type { Point } from './path.ts';
import { levelPips, pipEdge } from './spots.ts';
import type { TileShape } from './tiles.ts';

/** What the highlighted cells can do: the outline colour says it. */
export type HighlightMode = 'build' | 'mortgage' | 'redeem' | 'debt';

export interface Highlights {
  readonly mode: HighlightMode;
  /** Cells the action can take now; every other tile dims. */
  readonly cells: readonly number[];
  /** Cells picked for one more level («+1»): their next pip fills in honey. */
  readonly plus?: readonly number[];
}

/** Veil over the tiles that the action cannot take: light enough that owners and levels still read. */
export const DIM_ALPHA = 0.42;

const MODE_TOKEN: Record<HighlightMode, 'honey' | 'teal' | 'clay'> = {
  build: 'honey',
  redeem: 'teal',
  mortgage: 'clay',
  debt: 'clay',
};

/** The outline colour token of a mode (honey builds, teal redeems, clay raises cash). */
export function modeToken(mode: HighlightMode): 'honey' | 'teal' | 'clay' {
  return MODE_TOKEN[mode];
}

function flat(points: readonly Point[]): number[] {
  return points.flatMap((p) => [p.x, p.y]);
}

/** Cells of the same group as `cell` (itself included); empty for a cell that is not a group cell. */
export function groupSiblings(config: Config, cell: number): number[] {
  const def = config.board[cell];
  if (def?.kind !== 'property') return [];
  return config.board.flatMap((d, i) =>
    d.kind === 'property' && d.group === def.group ? [i] : [],
  );
}

/** The dimmed tiles and the outlines of the highlighted ones, under names, flags and tokens. */
export function drawHighlights(
  g: Graphics,
  shapes: readonly TileShape[],
  h: Highlights | null,
  unit: number,
): void {
  g.clear();
  if (h === null) return;
  const on = new Set(h.cells);
  const ink = colorNumber('ink');
  shapes.forEach((s, i) => {
    if (!on.has(i)) g.poly(flat(s.top), true).fill({ color: ink, alpha: DIM_ALPHA });
  });
  const color = colorNumber(modeToken(h.mode));
  const width = Math.max(2, unit * 0.9);
  for (const i of on) {
    const top = shapes[i]?.top;
    if (top === undefined) continue;
    g.poly(flat(top), true)
      .stroke({ width: width + 3, color: ink, join: 'round' })
      .poly(flat(top), true)
      .stroke({ width, color, join: 'round' });
  }
}

/** «+1»: the next pip of each picked cell filled in honey, over the tokens like the level pips themselves. */
export function drawPlusPips(
  g: Graphics,
  shapes: readonly TileShape[],
  h: Highlights | null,
  levels: readonly number[],
): void {
  g.clear();
  if (h === null) return;
  for (const i of h.plus ?? []) {
    const s = shapes[i];
    const level = levels[i] ?? 0;
    if (s?.band == null || level >= 3) continue;
    const { centres, radius } = levelPips(pipEdge(s.top, s.band));
    const q = centres[level];
    if (q === undefined) continue;
    g.circle(q.x, q.y, radius * 1.25)
      .fill({ color: colorNumber('honey') })
      .stroke({ width: Math.max(0.8, radius * 0.4), color: colorNumber('ink') });
  }
}

/** An event mark on one tile (island plan I-A2): a landing in the player's colour, a rent just paid. */
export interface CellFlash {
  readonly cell: number;
  readonly color: number;
}

/** Event marks: a soft fill and a bold outline in the event's colour, over the action highlights. */
export function drawFlashes(
  g: Graphics,
  shapes: readonly TileShape[],
  flashes: readonly CellFlash[],
  unit: number,
): void {
  g.clear();
  const ink = colorNumber('ink');
  const width = Math.max(2.5, unit * 1.1);
  for (const f of flashes) {
    const top = shapes[f.cell]?.top;
    if (top === undefined) continue;
    g.poly(flat(top), true)
      .fill({ color: f.color, alpha: 0.22 })
      .poly(flat(top), true)
      .stroke({ width: width + 3, color: ink, join: 'round' })
      .poly(flat(top), true)
      .stroke({ width, color: f.color, join: 'round' });
  }
}
