/**
 * Issue 112 decision 6: placeholder pawn sets until the final art (Pasha + AI, «Art: cosmetic rewards»). Flat vector
 * silhouettes named after meta-game §3, none of them a classic board-game token (D41 trade-dress table). A set has
 * five figures; a player who wears it stands as the figure of their seat number (player 1 the first, …), so the
 * pawns of one set differ on the board. Each figure stands on the seat-coloured base, feet at the origin, about as
 * tall as the base pawn (15 units of `s`).
 */
import type { Graphics } from 'pixi.js';

interface Paint {
  readonly fill: number;
  readonly ink: { readonly width: number; readonly color: number };
}

type Figure = (g: Graphics, s: number, p: Paint) => void;

const jug: Figure = (g, s, p) => {
  g.ellipse(0, -5.5 * s, 4.2 * s, 4.6 * s)
    .fill({ color: p.fill })
    .stroke(p.ink);
  g.rect(-1.8 * s, -13.5 * s, 3.6 * s, 4 * s)
    .fill({ color: p.fill })
    .stroke(p.ink);
  g.moveTo(4 * s, -7 * s)
    .quadraticCurveTo(7 * s, -9 * s, 1.8 * s, -12.5 * s)
    .stroke(p.ink);
};

const lantern: Figure = (g, s, p) => {
  g.rect(-3 * s, -11 * s, 6 * s, 10 * s)
    .fill({ color: p.fill })
    .stroke(p.ink);
  g.poly([-4 * s, -11 * s, 4 * s, -11 * s, 0, -14.5 * s], true)
    .fill({ color: p.fill })
    .stroke(p.ink);
  g.circle(0, -15.5 * s, 1 * s).stroke(p.ink);
};

const windmill: Figure = (g, s, p) => {
  g.poly([-3.5 * s, -1 * s, 3.5 * s, -1 * s, 2 * s, -11 * s, -2 * s, -11 * s], true)
    .fill({ color: p.fill })
    .stroke(p.ink);
  for (const [dx, dy] of [
    [5, -5],
    [-5, -5],
    [5, 5],
    [-5, 5],
  ] as const) {
    g.moveTo(0, -11 * s)
      .lineTo(dx * s, -11 * s + dy * s * 0.8)
      .stroke({ ...p.ink, width: p.ink.width * 2 });
  }
  g.circle(0, -11 * s, 1.2 * s)
    .fill({ color: p.fill })
    .stroke(p.ink);
};

const turtle: Figure = (g, s, p) => {
  g.ellipse(0, -4.5 * s, 5 * s, 4 * s)
    .fill({ color: p.fill })
    .stroke(p.ink);
  g.circle(5.5 * s, -3.5 * s, 1.8 * s)
    .fill({ color: p.fill })
    .stroke(p.ink);
  g.moveTo(-3 * s, -4.5 * s)
    .lineTo(3 * s, -4.5 * s)
    .moveTo(0, -8.5 * s)
    .lineTo(0, -1 * s)
    .stroke(p.ink);
};

const basket: Figure = (g, s, p) => {
  g.poly([-4.5 * s, -7 * s, 4.5 * s, -7 * s, 3.2 * s, -1 * s, -3.2 * s, -1 * s], true)
    .fill({ color: p.fill })
    .stroke(p.ink);
  g.moveTo(-3.5 * s, -7 * s)
    .quadraticCurveTo(0, -16 * s, 3.5 * s, -7 * s)
    .stroke({ ...p.ink, width: p.ink.width * 1.6 });
};

const lighthouse: Figure = (g, s, p) => {
  g.poly([-3 * s, -1 * s, 3 * s, -1 * s, 1.8 * s, -11 * s, -1.8 * s, -11 * s], true)
    .fill({ color: p.fill })
    .stroke(p.ink);
  g.rect(-2.2 * s, -13.5 * s, 4.4 * s, 2.5 * s)
    .fill({ color: p.fill })
    .stroke(p.ink);
  g.poly([-2.6 * s, -13.5 * s, 2.6 * s, -13.5 * s, 0, -16 * s], true)
    .fill({ color: p.fill })
    .stroke(p.ink);
};

const waterTower: Figure = (g, s, p) => {
  g.moveTo(-3 * s, -1 * s)
    .lineTo(-2 * s, -8 * s)
    .moveTo(3 * s, -1 * s)
    .lineTo(2 * s, -8 * s)
    .stroke({ ...p.ink, width: p.ink.width * 1.6 });
  g.roundRect(-4 * s, -14 * s, 8 * s, 6 * s, 1.5 * s)
    .fill({ color: p.fill })
    .stroke(p.ink);
};

const bellTower: Figure = (g, s, p) => {
  g.rect(-3 * s, -11 * s, 6 * s, 10 * s)
    .fill({ color: p.fill })
    .stroke(p.ink);
  g.poly([-3.6 * s, -11 * s, 3.6 * s, -11 * s, 0, -16 * s], true)
    .fill({ color: p.fill })
    .stroke(p.ink);
  g.moveTo(-1.5 * s, -5 * s)
    .lineTo(-1.5 * s, -8 * s)
    .quadraticCurveTo(0, -10 * s, 1.5 * s, -8 * s)
    .lineTo(1.5 * s, -5 * s)
    .stroke(p.ink);
};

const mill: Figure = (g, s, p) => {
  g.rect(-4 * s, -8 * s, 7 * s, 7 * s)
    .fill({ color: p.fill })
    .stroke(p.ink);
  g.poly([-4.8 * s, -8 * s, 3.8 * s, -8 * s, -0.5 * s, -12.5 * s], true)
    .fill({ color: p.fill })
    .stroke(p.ink);
  g.circle(3.5 * s, -4 * s, 3 * s)
    .fill({ color: p.fill })
    .stroke(p.ink);
  g.circle(3.5 * s, -4 * s, 0.8 * s).fill({ color: p.ink.color });
};

const observatory: Figure = (g, s, p) => {
  g.rect(-4 * s, -7 * s, 8 * s, 6 * s)
    .fill({ color: p.fill })
    .stroke(p.ink);
  g.moveTo(-4 * s, -7 * s)
    .arc(0, -7 * s, 4 * s, Math.PI, 0)
    .closePath()
    .fill({ color: p.fill })
    .stroke(p.ink);
  g.moveTo(0, -9 * s)
    .lineTo(3.5 * s, -13 * s)
    .stroke({ ...p.ink, width: p.ink.width * 2 });
};

/** Figures of each set by item id, in the order of meta-game §3. */
export const PAWN_SETS: Readonly<Record<string, readonly Figure[]>> = {
  'pawnSet.island-crafts': [jug, lantern, windmill, turtle, basket],
  'pawnSet.towers-and-lights': [lighthouse, waterTower, bellTower, mill, observatory],
};

/** Draws the figure of `player` (1–5) from the set `id` over its base; false = no such set (the base pawn draws). */
export function drawSetFigure(
  g: Graphics,
  id: string,
  player: number,
  s: number,
  paint: Paint,
): boolean {
  const set = PAWN_SETS[id];
  const figure = set?.[(Math.max(1, player) - 1) % set.length];
  if (figure === undefined) return false;
  figure(g, s, paint);
  return true;
}
