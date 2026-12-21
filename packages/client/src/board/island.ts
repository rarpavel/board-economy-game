/**
 * Geometry of the island diorama (design artboard B01, generator `board.py` `board_svg`): the same closed path as
 * `path.ts`, with a tile per cell across the road, the island's shore and cliff around it and the sand plaza inside.
 * Pure numbers in canvas px, so it is unit-tested without WebGL; `BoardView` only paints it.
 */
import { BOARD_SIZE } from '@rollisle/protocol';
import { iso, loopSampler, type BoardGeometry, type Point } from './path.ts';

/** World units (the loop is about 200 across), as in the design generator. */
const TILE_HALF = 11.5;
/** Gap between neighbour tiles along the road, on each side. */
const TILE_GAP = 0.9;
/** Tiles stand this high over the sand. */
export const TILE_LIFT = 3;
const SHORE = TILE_HALF + 16;
const BAND = TILE_HALF + 6;
const PLAZA = -(TILE_HALF + 6);
const SHADOW = TILE_HALF + 24;
const CLIFF_DROP = 14;
/** Steps of the shoal around the cliff's foot, outermost first (island plan I-V2). */
const SHOAL = [SHORE + 26, SHORE + 17, SHORE + 9, SHORE + 3] as const;
const LABEL_OUT = TILE_HALF + 21;
const RING_POINTS = 180;

export type Quad = readonly [Point, Point, Point, Point];

export interface IslandGeometry extends BoardGeometry {
  /** Top face of each cell's tile, corners in order (outer start, outer end, inner end, inner start). */
  readonly tiles: readonly Quad[];
  /** The same corners on the sand: with `tiles` they make the tile's side faces. */
  readonly tileFeet: readonly Quad[];
  /** Cell indices from the far side of the island to the near one (painter's order). */
  readonly order: readonly number[];
  /** Island top outline, and the same outline lowered: the cliff under it. */
  readonly shore: readonly Point[];
  readonly cliff: readonly Point[];
  /** Darker water around the cliff. */
  readonly shadow: readonly Point[];
  /** Rings of the shoal on the water at the cliff's foot, outermost first; they may reach past the canvas. */
  readonly shoal: readonly (readonly Point[])[];
  /** Sand band the tiles stand on, and the plaza inside the road. */
  readonly band: readonly Point[];
  readonly plaza: readonly Point[];
  /** Where a cell's name goes: outside the island, next to its tile. */
  readonly labels: readonly Point[];
  /** Canvas px per world unit. */
  readonly unit: number;
  /** Centre of the plaza. */
  readonly centre: Point;
}

/** The island fitted into a `width` × `height` box with `margin` px on every side (cliff and shadow included). */
export function islandGeometry(width: number, height: number, margin: number): IslandGeometry {
  const { at, total } = loopSampler();
  const seg = 1 / BOARD_SIZE;
  /** Unit normal of the road at `d`, pointing away from the island's middle. */
  const outward = (d: number): Point => {
    const e = 0.5 / total;
    const a = at(d - e);
    const b = at(d + e);
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    const n = { x: -(b.y - a.y) / l, y: (b.x - a.x) / l };
    const p = at(d);
    return p.x * n.x + p.y * n.y < 0 ? { x: -n.x, y: -n.y } : n;
  };
  const off = (d: number, by: number): Point => {
    const p = at(d);
    const n = outward(d);
    return { x: p.x + n.x * by, y: p.y + n.y * by };
  };
  const ring = (by: number): Point[] =>
    Array.from({ length: RING_POINTS }, (_, k) => iso(off(k / RING_POINTS, by)));

  const shoreW = ring(SHORE);
  const shadowW = ring(SHADOW).map((p) => ({ x: p.x, y: p.y + 20 }));
  const cliffW = shoreW.map((p) => ({ x: p.x, y: p.y + CLIFF_DROP }));
  const all = [...shoreW, ...cliffW];
  const xs = all.map((p) => p.x);
  const ys = all.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX;
  const spanY = Math.max(...ys) - minY;
  const unit = Math.min((width - 2 * margin) / spanX, (height - 2 * margin) / spanY);
  const offX = (width - spanX * unit) / 2;
  const offY = (height - spanY * unit) / 2;
  const fit = (p: Point): Point => ({
    x: offX + (p.x - minX) * unit,
    y: offY + (p.y - minY) * unit,
  });

  const gap = TILE_GAP / total;
  const corners = (i: number): readonly Point[] => {
    const d0 = seg * i + gap;
    const d1 = seg * (i + 1) - gap;
    return [off(d0, TILE_HALF), off(d1, TILE_HALF), off(d1, -TILE_HALF), off(d0, -TILE_HALF)];
  };
  const quad = (pts: readonly Point[], z: number): Quad =>
    pts.map((p) => fit(iso(p, z))) as unknown as Quad;
  const index = Array.from({ length: BOARD_SIZE }, (_, i) => i);
  const mids = index.map((i) => at(seg * (i + 0.5)));
  const cells = mids.map((p) => fit(iso(p, TILE_LIFT)));
  const steps = BOARD_SIZE * 4;
  const a = cells[0] as Point;
  const b = cells[1] as Point;
  return {
    cells,
    road: Array.from({ length: steps }, (_, k) => fit(iso(at(k / steps), TILE_LIFT))),
    cellLength: Math.hypot(b.x - a.x, b.y - a.y),
    tiles: index.map((i) => quad(corners(i), TILE_LIFT)),
    tileFeet: index.map((i) => quad(corners(i), 0)),
    order: [...index].sort((p, q) => iso(mids[p] as Point).y - iso(mids[q] as Point).y),
    shore: shoreW.map(fit),
    cliff: cliffW.map(fit),
    shadow: shadowW.map(fit),
    shoal: SHOAL.map((by) => ring(by).map((p) => fit({ x: p.x, y: p.y + CLIFF_DROP }))),
    band: ring(BAND).map(fit),
    plaza: ring(PLAZA).map(fit),
    labels: index.map((i) => fit(iso(off(seg * (i + 0.5), LABEL_OUT)))),
    unit,
    centre: fit(iso({ x: 0, y: 0 })),
  };
}

/** Whether `p` lies inside a convex quad (either winding). */
export function inQuad(q: Quad, p: Point): boolean {
  let sign = 0;
  for (let k = 0; k < 4; k++) {
    const a = q[k] as Point;
    const b = q[(k + 1) % 4] as Point;
    const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (cross === 0) continue;
    const s = Math.sign(cross);
    if (sign !== 0 && s !== sign) return false;
    sign = s;
  }
  return true;
}

/**
 * Share of a tile, about its middle, that belongs to that tile before anything drawn over it (round 2 plan H14): at a
 * small cell step a neighbour's building or token covers the middle of a tile, and a tap there must still pick it.
 */
export const TILE_CORE = 0.6;

/** The cell whose tile's core (`TILE_CORE` of it, about its middle) is under a canvas point; null elsewhere. */
export function tileCoreAt(geo: IslandGeometry, p: Point, core = TILE_CORE): number | null {
  for (let k = geo.order.length - 1; k >= 0; k--) {
    const i = geo.order[k] as number;
    const q = geo.tiles[i] as Quad;
    const cx = (q[0].x + q[1].x + q[2].x + q[3].x) / 4;
    const cy = (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
    const f = (v: Point): Point => ({ x: cx + (v.x - cx) * core, y: cy + (v.y - cy) * core });
    const shrunk: Quad = [f(q[0]), f(q[1]), f(q[2]), f(q[3])];
    if (inQuad(shrunk, p)) return i;
  }
  return null;
}

/** The cell whose tile is under a canvas point, nearest first; null on water, sand or the plaza. */
export function cellAt(geo: IslandGeometry, p: Point): number | null {
  for (let k = geo.order.length - 1; k >= 0; k--) {
    const i = geo.order[k] as number;
    if (inQuad(geo.tiles[i] as Quad, p)) return i;
  }
  return null;
}
