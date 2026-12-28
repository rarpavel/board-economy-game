/**
 * Where things stand on a tile (plan I-T3, island audit H4 and M4): the building towards the tile's outer edge, the
 * tokens towards its inner edge (the road), several of them side by side, and the level pips in the group band. Pure numbers on the
 * painted tile (`TileShape`), unit-tested without WebGL.
 */
import type { Quad } from './island.ts';
import { ownerStrip } from './ownership.ts';
import type { Point } from './path.ts';

/** How far from the tile's middle towards its outer edge the building's ground line stands (0 middle, 1 edge). */
export const BUILDING_OUT = 0.3;
/** How far from the tile's middle towards its inner edge a token stands on its own, and the middle of a crowd. */
const TOKEN_IN = 0.6;
const CROWD_IN = 0.2;
/** Most tokens on one cell (five seats). */
export const CROWD_MAX = 5;
/**
 * Where the tokens of a shared cell stand, in screen px per px of a token's width, the front one first: side by side
 * across the screen whatever way the road runs (along the side roads they stood one behind another), the row behind
 * higher up, so that every head shows. The front one is lowest, is drawn over the others and has its right side free, where the
 * viewer's flag stands.
 */
const CROWDS: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  2: [
    [0.46, 0.1],
    [-0.46, -0.1],
  ],
  3: [
    [0.5, 0.28],
    [-0.5, 0.18],
    [-0.02, -0.46],
  ],
  4: [
    [0.5, 0.32],
    [-0.5, 0.22],
    [0.26, -0.44],
    [-0.72, -0.42],
  ],
  5: [
    [0.5, 0.36],
    [-0.46, 0.26],
    [0.6, -0.44],
    [-0.92, -0.36],
    [-0.16, -0.46],
  ],
};
/** Size of each token of a shared cell over the figure's own size, by how many stand there; the front one's gain. */
const CROWD_SIZE: Readonly<Record<number, number>> = { 2: 1, 3: 0.95, 4: 0.9, 5: 0.8 };
const FRONT_GAIN = 1.15;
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

/** Spot of the `k`-th of `n` tokens on a tile (0 is the front one); `width` is a token's own width in px. */
export function tokenSpot(top: Quad, k: number, n: number, width: number): Point {
  const middle = tileMiddle(top);
  const inner = mid(top[2], top[3]);
  const [dx, dy] = CROWDS[Math.min(n, CROWD_MAX)]?.[k] ?? [0, 0];
  const base = lerp(middle, inner, n > 1 ? CROWD_IN : TOKEN_IN);
  return { x: base.x + dx * width, y: base.y + dy * width };
}

/**
 * Size of the `k`-th of `n` tokens on a tile over the figure's own size: `alone` for one, never more than that in a
 * crowd, where the front one is a little bigger than the rest.
 */
export function tokenSize(k: number, n: number, alone: number): number {
  if (n < 2) return alone;
  const size = CROWD_SIZE[Math.min(n, CROWD_MAX)] ?? 1;
  return Math.min(alone, k === 0 ? size * FRONT_GAIN : size);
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
