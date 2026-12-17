/**
 * Owner flags (design audit Z11, Z18): player N always has its own flag shape, so ownership never rests on color
 * alone. Shapes from the design system (triangle, square, swallowtail, round, diamond), in an 11 × 12 box with the pole
 * at x = 1 from y = 0 to 11.
 */
import type { Point } from './path.ts';

const ROUND: Point[] = [
  { x: 1, y: 0 },
  { x: 6, y: 0 },
  ...Array.from({ length: 9 }, (_, k) => {
    const a = -Math.PI / 2 + (Math.PI * (k + 1)) / 10;
    return { x: 6 + 3 * Math.cos(a), y: 3 + 3 * Math.sin(a) };
  }),
  { x: 6, y: 6 },
  { x: 1, y: 6 },
];

export const FLAG_SHAPES: Readonly<Record<number, readonly Point[]>> = {
  1: [
    { x: 1, y: 0 },
    { x: 10, y: 3 },
    { x: 1, y: 6 },
  ],
  2: [
    { x: 1, y: 0 },
    { x: 9, y: 0 },
    { x: 9, y: 6 },
    { x: 1, y: 6 },
  ],
  3: [
    { x: 1, y: 0 },
    { x: 10, y: 0 },
    { x: 7, y: 3 },
    { x: 10, y: 6 },
    { x: 1, y: 6 },
  ],
  4: ROUND,
  5: [
    { x: 1, y: 3 },
    { x: 5.5, y: 0 },
    { x: 10, y: 3 },
    { x: 5.5, y: 6 },
  ],
};

export function flagShape(player: number): readonly Point[] {
  const shape = FLAG_SHAPES[player];
  if (shape === undefined) throw new Error(`no flag for player ${player}`);
  return shape;
}

/** SVG path of a flag, for DOM avatars. */
export function flagSvgPath(player: number): string {
  const [first, ...rest] = flagShape(player);
  if (first === undefined) return '';
  const f = (n: number): string => n.toFixed(2).replace(/\.?0+$/, '');
  return `M${f(first.x)} ${f(first.y)}${rest.map((p) => ` L${f(p.x)} ${f(p.y)}`).join('')} Z`;
}
