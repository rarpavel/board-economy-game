/**
 * The closed path of 32 cells (spec §2, §14; design system «Ізометрія і поле»): one template for every skin. Ported
 * from the design generator (design-v1/generator/board.py `loop_pt`, `build_path`, `iso`, `cell_xy`): an organic
 * island loop, split into 32 equal arc lengths, projected to 2.5D isometry (camera ~30°).
 */
import { BOARD_SIZE } from '@rollisle/protocol';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Island loop in world units, t in [0, 1). */
function loopPoint(t: number): Point {
  const a = 2 * Math.PI * t - Math.PI * 0.75;
  const n = 3.2;
  const c = Math.cos(a);
  const s = Math.sin(a);
  let r = 1 / (Math.abs(c) ** n + Math.abs(s) ** n) ** (1 / n);
  r *= 1 + 0.05 * Math.sin(3 * a + 0.6) + 0.03 * Math.cos(5 * a);
  return { x: 100 * r * c, y: 100 * r * s };
}

const COS30 = Math.cos(Math.PI / 6);
const SIN30 = Math.sin(Math.PI / 6);

/** World point to 2.5D screen units; `z` lifts it straight up. */
export function iso(p: Point, z = 0): Point {
  return { x: (p.x - p.y) * COS30, y: (p.x + p.y) * SIN30 - z };
}

const SAMPLES = 3200;

/** World points at equal arc lengths: `count` points, starting at the middle of each of the 32 cells when shifted. */
function arcSampler(): (d: number) => Point {
  return loopSampler().at;
}

/** The loop by arc length: `at(d)` for d ∈ [0, 1) of the way round, and its whole length in world units. */
export function loopSampler(): { readonly at: (d: number) => Point; readonly total: number } {
  const pts: Point[] = [];
  for (let k = 0; k < SAMPLES; k++) pts.push(loopPoint(k / SAMPLES));
  const len: number[] = [0];
  for (let k = 1; k <= SAMPLES; k++) {
    const a = pts[k - 1] as Point;
    const b = pts[k % SAMPLES] as Point;
    len.push((len[k - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = len[SAMPLES] as number;
  const at = (d: number): Point => {
    const dd = (((d % 1) + 1) % 1) * total;
    let lo = 0;
    let hi = SAMPLES;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if ((len[m] as number) <= dd) lo = m;
      else hi = m;
    }
    const f = (dd - (len[lo] as number)) / ((len[lo + 1] as number) - (len[lo] as number));
    const a = pts[lo] as Point;
    const b = pts[(lo + 1) % SAMPLES] as Point;
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  };
  return { at, total };
}

export interface BoardGeometry {
  /** Centre of each cell, index = cell index. */
  readonly cells: readonly Point[];
  /** The road as a closed polyline (cell boundaries and centres). */
  readonly road: readonly Point[];
  /** Length of one cell along the road, in output pixels. */
  readonly cellLength: number;
}

/** Path fitted into a `width` × `height` box with `margin` pixels on every side. */
export function boardGeometry(width: number, height: number, margin: number): BoardGeometry {
  const at = arcSampler();
  const steps = BOARD_SIZE * 4;
  const roadWorld = Array.from({ length: steps }, (_, k) => iso(at(k / steps)));
  const cellsWorld = Array.from({ length: BOARD_SIZE }, (_, i) => iso(at((i + 0.5) / BOARD_SIZE)));
  const xs = roadWorld.map((p) => p.x);
  const ys = roadWorld.map((p) => p.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const spanX = Math.max(...xs) - minX;
  const spanY = Math.max(...ys) - minY;
  const scale = Math.min((width - 2 * margin) / spanX, (height - 2 * margin) / spanY);
  const offX = (width - spanX * scale) / 2;
  const offY = (height - spanY * scale) / 2;
  const fit = (p: Point): Point => ({
    x: offX + (p.x - minX) * scale,
    y: offY + (p.y - minY) * scale,
  });
  const cells = cellsWorld.map(fit);
  const a = cells[0] as Point;
  const b = cells[1] as Point;
  return { cells, road: roadWorld.map(fit), cellLength: Math.hypot(b.x - a.x, b.y - a.y) };
}

/** Cells a token passes moving forward from `from` to `to` (both included), wrapping past the start. */
export function forwardPath(from: number, to: number): number[] {
  const steps = (((to - from) % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
  return Array.from({ length: steps + 1 }, (_, k) => (from + k) % BOARD_SIZE);
}
