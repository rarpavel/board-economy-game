/**
 * Who owns a tile, on the tile itself (plan I-T2, island audit H3): a narrow cant of the owner's colour along the
 * tile's inner edge, a honey outline on the viewer's own tiles, and one outline (honey for the viewer, else the owner's
 * colour) around a group that one player holds whole. Ownership is never colour alone: the flag shapes (flags.ts) stay.
 * The inner edge strip itself (`ownerStrip`) carries the group's colour (tiles.ts), so a building over the outer band
 * never leaves a tile without its group (round-2 audit, island-1 H3). Pure geometry here (`ownerStrip`, `ownerCant`,
 * `heldRuns`, `runOutline`), unit-tested without WebGL.
 */
import type { Graphics } from 'pixi.js';
import { colorNumber } from '../design/tokens.ts';
import type { Quad } from './island.ts';
import type { CellView, Config } from './model.ts';
import type { Point } from './path.ts';
import type { TileShape } from './tiles.ts';

/** Share of the tile's depth (inner edge outwards) the inner edge strip takes: the group's colour and the level pips. */
export const OWNER_DEPTH = 0.2;
/**
 * Share of the tile's depth the owner's cant takes, inside the inner strip. Narrow: the group's colour stays the tile's
 * loudest colour, the owner reads from the cant, the flag's shape and the outlines (round-2 audit, island-1 H3).
 */
export const CANT_DEPTH = 0.08;

function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function flat(points: readonly Point[]): number[] {
  return points.flatMap((p) => [p.x, p.y]);
}

/** The inner edge strip of a tile top (corners: outer start, outer end, inner end, inner start). */
export function ownerStrip(top: Quad): Quad {
  return [lerp(top[3], top[0], OWNER_DEPTH), lerp(top[2], top[1], OWNER_DEPTH), top[2], top[3]];
}

/** The owner's cant along the inner edge of a tile top, inside `ownerStrip` (same corner order). */
export function ownerCant(top: Quad): Quad {
  return [lerp(top[3], top[0], CANT_DEPTH), lerp(top[2], top[1], CANT_DEPTH), top[2], top[3]];
}

/**
 * Runs of neighbouring cells of one group that a single player owns whole (every object of the group is theirs), in
 * road order; a group cut by an event cell gives two runs. Owner as a player number.
 */
export function heldRuns(
  cells: readonly CellView[],
  config: Config,
): { readonly owner: number; readonly cells: readonly number[] }[] {
  const owners = new Map<string, number | null>();
  config.board.forEach((def, i) => {
    if (def.kind !== 'property') return;
    const owner = cells[i]?.owner ?? null;
    const seen = owners.get(def.group);
    owners.set(def.group, seen === undefined || seen === owner ? owner : null);
  });
  const runs: { owner: number; cells: number[] }[] = [];
  let run: { group: string; owner: number; cells: number[] } | null = null;
  config.board.forEach((def, i) => {
    const owner = def.kind === 'property' ? (owners.get(def.group) ?? null) : null;
    if (def.kind !== 'property' || owner === null) {
      run = null;
      return;
    }
    if (run !== null && run.group === def.group) run.cells.push(i);
    else {
      run = { group: def.group, owner, cells: [i] };
      runs.push(run);
    }
  });
  return runs.map((r) => ({ owner: r.owner, cells: r.cells }));
}

/** Outline around joined tiles: their outer edges in road order, then their inner edges back. */
export function runOutline(shapes: readonly TileShape[], cells: readonly number[]): Point[] {
  const tops = cells.map((i) => (shapes[i] as TileShape).top);
  return [
    ...tops.flatMap((t) => [t[0], t[1]]),
    ...[...tops].reverse().flatMap((t) => [t[2], t[3]]),
  ];
}

/**
 * Owner cants, the viewer's honey outlines and the outlines of groups held whole. `viewer` is the viewer's player
 * number (null for a spectator). Mortgaged tiles keep their cant: the mortgage has its own mark.
 */
export function drawOwnership(
  g: Graphics,
  shapes: readonly TileShape[],
  cells: readonly CellView[],
  config: Config,
  viewer: number | null,
  unit: number,
  /** The colour number of a player (`BoardView.setColours`). */
  colourOf: (player: number) => number = (player) => player,
): void {
  const ink = colorNumber('ink');
  for (const c of cells) {
    const shape = shapes[c.index];
    if (c.owner === null || shape === undefined) continue;
    const strip = ownerCant(shape.top);
    g.poly(flat(strip), true)
      .fill({ color: colorNumber(`player-${colourOf(c.owner)}`) })
      .moveTo(strip[0].x, strip[0].y)
      .lineTo(strip[1].x, strip[1].y)
      .stroke({ width: Math.max(1, 0.4 * unit), color: ink, alpha: 0.7 });
  }
  const runs = heldRuns(cells, config);
  // The viewer's whole groups get one honey outline, not a honey outline per tile over the group's.
  const mineInRuns = new Set(runs.filter((r) => r.owner === viewer).flatMap((r) => r.cells));
  if (viewer !== null) {
    for (const c of cells) {
      const shape = shapes[c.index];
      if (c.owner !== viewer || shape === undefined || mineInRuns.has(c.index)) continue;
      g.poly(flat(shape.top), true).stroke({
        width: Math.max(1.4, 0.7 * unit),
        color: colorNumber('honey'),
        join: 'round',
      });
    }
  }
  for (const run of runs) {
    const outline = flat(runOutline(shapes, run.cells));
    g.poly(outline, true)
      .stroke({ width: Math.max(3, 1.6 * unit), color: ink, join: 'round' })
      .poly(outline, true)
      .stroke({
        width: Math.max(1.6, 0.9 * unit),
        color: colorNumber(run.owner === viewer ? 'honey' : `player-${colourOf(run.owner)}`),
        join: 'round',
      });
  }
}
