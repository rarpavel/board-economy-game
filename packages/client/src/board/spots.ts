/**
 * Where things stand on a tile (plan I-T3, island audit H4 and M4): the building towards the tile's outer edge, the
 * tokens on its inner edge (the road) in up to two rows, and the level pips in the group band. Pure numbers on the
 * painted tile (`TileShape`), unit-tested without WebGL.
 */
import type { Quad } from './island.ts';
import { ownerStrip } from './ownership.ts';
import type { Point } from './path.ts';

/** How far from the tile's middle towards its outer edge the building's ground line stands (0 middle, 1 edge). */
export const BUILDING_OUT = 0.3;
/** Token rows, from the middle towards the inner edge: the first (front on the road) and the second. */
const ROW_IN: readonly [number, number] = [0.6, 0.15];
/** Most tokens in one row before a second row starts. */
export const ROW_MAX = 3;
/** How far from the tile's middle towards its end side the flag pole stands (0 middle, 1 the side). */
const FLAG_ASIDE = 0.72;
/** Level pips along the band (0 start, 1 end), clear of the group sign (tiles.ts `SIGN_AT`). */
const PIP_AT: readonly number[] = [0.52, 0.68, 0.84];

function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function mid(a: Point, b: Point): Point {
  return lerp(a, b, 0.5);
}

/** Middle of a tile top. */
export function tileMiddle(top: Quad): Point {
  return mid(mid(top[0], top[2]), mid(top[1], top[3]));
}

/** Ground point of a tile's building: off the middle towards the outer edge, so the road stays free for tokens. */
export function buildingSpot(top: Quad): Point {
  return lerp(tileMiddle(top), mid(top[0], top[1]), BUILDING_OUT);
}

/**
 * Foot of a tile's flag pole: towards the tile's end side, off the middle where the building stands, so the flag marks
 * the tile without standing on its building (round-2 audit, island-1 H4).
 */
export function flagSpot(top: Quad): Point {
  return lerp(tileMiddle(top), mid(top[1], top[2]), FLAG_ASIDE);
}

/**
 * Spot of the `k`-th of `n` tokens on a tile: along the road on the inner edge, `gap` px apart; past `ROW_MAX` the
 * rest stand in a second row behind the first.
 */
export function tokenSpot(top: Quad, k: number, n: number, gap: number): Point {
  const middle = tileMiddle(top);
  const inner = mid(top[2], top[3]);
  const along = {
    x: mid(top[1], top[2]).x - mid(top[0], top[3]).x,
    y: mid(top[1], top[2]).y - mid(top[0], top[3]).y,
  };
  const len = Math.hypot(along.x, along.y) || 1;
  const front = Math.min(n, ROW_MAX);
  const row = k < front ? 0 : 1;
  const inRow = row === 0 ? front : n - front;
  const col = row === 0 ? k : k - front;
  // The second row sits half a gap aside, so its tokens show between those of the first.
  const offset = (col - (inRow - 1) / 2) * gap + (row === 1 ? gap / 2 : 0);
  const base = lerp(middle, inner, ROW_IN[row]);
  return { x: base.x + (along.x / len) * offset, y: base.y + (along.y / len) * offset };
}

/**
 * The edge strip that carries the level pips: the group band (outer edge) or the inner strip (`ownerStrip`), whichever
 * is lower on screen, i.e. nearer the viewer. The building stands on the tile and hides the far one.
 */
export function pipEdge(top: Quad, band: Quad): Quad {
  const strip = ownerStrip(top);
  const y = (q: Quad): number => (q[0].y + q[1].y + q[2].y + q[3].y) / 4;
  return y(band) >= y(strip) ? band : strip;
}

/** Centres of the three level pips in an edge strip (band or inner strip), and their radius in px. */
export function levelPips(band: Quad): {
  readonly centres: readonly Point[];
  readonly radius: number;
} {
  const depth = Math.hypot(
    mid(band[0], band[1]).x - mid(band[2], band[3]).x,
    mid(band[0], band[1]).y - mid(band[2], band[3]).y,
  );
  const length = Math.hypot(band[1].x - band[0].x, band[1].y - band[0].y);
  return {
    centres: PIP_AT.map((t) => mid(lerp(band[0], band[1], t), lerp(band[3], band[2], t))),
    // Big enough to count on a phone's overview (round-2 audit, island-1 M3: 2–3 CSS px were lost).
    // Never wider than the strip itself: on a small phone it is barely 3 px deep.
    radius: Math.min(depth * 0.45, Math.max(2.2, Math.min(depth * 0.4, length * 0.075))),
  };
}
