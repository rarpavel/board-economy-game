/**
 * Spec §25 З962, «Ліхтарний риф» (docs/product/reef-skin.md): the great shell breathes round its glowing pearl and the corals
 * beside it sway; now and then it half closes, then opens wide and lets out a cloud of bubbles. The coral clumps in the
 * water sway and a submarine goes by in the gull's place.
 */
import { Container, Graphics } from 'pixi.js';
import { colorNumber } from '../../design/tokens.ts';
import { onScreen } from '../life.ts';
import type { Point } from '../path.ts';
import {
  Bob,
  near,
  smooth,
  TAU,
  Warp,
  wave,
  type Rare,
  type SkinLife,
  type SkinLifeFactory,
  type SkinStage,
} from './kit.ts';

const BREATH_MS = 5200;
const SWAY_MS = 6400;
/** The shell closes over its pearl and opens again in 6 s, first after 12 s, then every 28–40 s. */
const YAWN_MS = 6000;
const YAWN_GAPS_MS = [12000, 33000, 40000, 28000] as const;
/** A submarine crosses the far water in 14 s, first after 5 s, then every 25–35 s. */
const DIVE_MS = 14000;
const DIVE_GAPS_MS = [5000, 29000, 35000, 25000] as const;
const FLYER_CSS = 32;

const HULL = colorNumber('life-sub');
const DECK = colorNumber('life-sub-deck');
const PEARL = colorNumber('life-pearl');
const TRIM = colorNumber('life-dial');
const BRASS = colorNumber('life-brass');
const LIGHT = colorNumber('card');

// Places on the centre picture (520 × 400 px, environment/centre.webp).
const HEART: Point = { x: 260, y: 212 };
const PEARL_R = 45;
/** The lid turns on this line and is this tall. */
const HINGE_Y = 228;
const LID = 150;
const CORALS: readonly Point[] = [
  { x: 105, y: 190 },
  { x: 415, y: 180 },
];
const BUBBLES = 9;

/** How far the lid is down, 0..1, at `k` 0..1 of a yawn: closing slowly, then quickly open and a little beyond. */
export function lidAt(k: number): number {
  return smooth(0, 0.45, k) * smooth(0.72, 0.55, k) - 0.35 * near({ x: 0.76, y: 0 }, 0.07, k, 0);
}

/** Where the shell's picture is bent at (x, y): `down` 1 = the lid is lowest, `t` for the corals' sway. */
export function shellAt(x: number, y: number, down: number, t: number): Point {
  const lid = Math.max(0, Math.min(1, (HINGE_Y - y) / LID));
  // The pearl does not move under the lid, and neither do the corals in front of its sides.
  const free =
    smooth(PEARL_R, PEARL_R * 1.8, Math.hypot(x - HEART.x, y - HEART.y)) *
    smooth(105, 175, x) *
    smooth(415, 345, x);
  const sway = CORALS.reduce(
    (sum, at, k) => sum + near(at, 55, x, y) * Math.sin((TAU * t) / SWAY_MS + k * 2.1),
    0,
  );
  return { x: 5 * lid * sway, y: 46 * lid * free * down };
}

class Shell {
  private readonly warp: Warp;
  private readonly halo = new Graphics()
    .circle(0, 0, PEARL_R * 1.9)
    .fill({ color: PEARL, alpha: 0.16 })
    .circle(0, 0, PEARL_R * 1.45)
    .fill({ color: PEARL, alpha: 0.2 })
    .circle(0, 0, PEARL_R)
    .fill({ color: LIGHT, alpha: 0.28 });
  private readonly bubbles = Array.from({ length: BUBBLES }, (_, k) => ({
    // From the shell's lips, spread evenly.
    from: { x: HEART.x + (((k * 5) % BUBBLES) - (BUBBLES - 1) / 2) * 24, y: 205 - (k % 3) * 12 },
    phase: (k * 0.618) % 1,
    size: 0.6 + 0.2 * (k % 3),
    g: bubble(8),
  }));
  private odd = false;
  private readonly yawn: Rare;

  constructor(stage: SkinStage, centre: NonNullable<SkinStage['centre']>) {
    this.yawn = stage.rare('yawn', YAWN_GAPS_MS, YAWN_MS);
    this.warp = new Warp(centre, stage.layer);
    this.halo.position.set(HEART.x, HEART.y);
    this.warp.space.addChild(this.halo, ...this.bubbles.map((b) => b.g));
  }

  step(t: number, dt: number, still: boolean, css: number): void {
    this.warp.show(true);
    const k = this.yawn.step(dt, still);
    const lid = k === null ? 0 : lidAt(k);
    const breath = wave(t, BREATH_MS);
    // The slow breath is bent on every second frame: half the work, and no eye sees the difference.
    this.odd = !this.odd;
    if (this.odd || lid !== 0)
      this.warp.bend((x, y) => shellAt(x, y, 0.22 * breath + Math.max(lid, -0.3), t));

    // The pearl shines softly, and brighter for a moment as the shell opens.
    const open = k === null ? 0 : smooth(0.55, 0.76, k) * smooth(1, 0.8, k);
    this.halo.alpha = 0.45 + 0.3 * breath + 0.25 * open;
    this.halo.scale.set(1 + 0.05 * breath + 0.18 * open);

    const size = onScreen(4, css * this.warp.space.scale.x, 9) / 9;
    for (const { g, from, phase, size: own } of this.bubbles) {
      const p = (t / 6800 + phase) % 1;
      g.position.set(from.x + 9 * Math.sin(p * TAU * 1.5 + phase * TAU), from.y - 170 * p);
      g.scale.set(size * own * (0.7 + 0.5 * p) * (1 + 0.45 * open));
      g.alpha = smooth(0, 0.12, p) * smooth(1, 0.65, p) * (0.65 + 0.35 * open);
    }
  }

  rest(): void {
    this.warp.show(false);
    this.yawn.stop();
  }
}

/** A round bubble of radius `r` with its spot of light. */
function bubble(r: number): Graphics {
  return new Graphics()
    .circle(0, 0, r)
    .fill({ color: LIGHT, alpha: 0.3 })
    .stroke({ width: r * 0.2, color: LIGHT })
    .circle(-r * 0.35, -r * 0.35, r * 0.24)
    .fill({ color: LIGHT });
}

/** A submarine with a trail of bubbles on its way over the far water. */
class Submarine {
  private readonly g = new Container();
  private readonly screw = new Graphics().ellipse(0, 0, 1.6, 8).fill({ color: BRASS });
  private readonly trail = [0, 1, 2].map((k) => ({ g: bubble(2.6 - 0.4 * k), phase: k / 3 }));
  private readonly rare: Rare;
  private readonly width: number;
  /** Over the water between the canvas's top and the island, nearer the island on a tall phone canvas. */
  private readonly y: number;

  constructor(stage: SkinStage) {
    this.rare = stage.rare('dive', DIVE_GAPS_MS, DIVE_MS);
    this.width = stage.width;
    const shore = Math.min(...stage.geo.shore.map((p) => p.y));
    this.y = Math.max(stage.height * 0.09, shore * 0.72);
    const hull = new Graphics()
      .poly([-19, 0, -29, -9, -26, 0, -29, 9], true)
      .fill({ color: DECK })
      .roundRect(-7, -19, 15, 12, 4)
      .fill({ color: DECK })
      .rect(3, -26, 2.6, 9)
      .fill({ color: BRASS })
      .rect(3, -27, 7, 3)
      .fill({ color: BRASS })
      .ellipse(0, 0, 25, 11.5)
      .fill({ color: HULL })
      .ellipse(1, -4.5, 17, 4)
      .fill({ color: LIGHT, alpha: 0.28 });
    for (const x of [-10, 1, 12])
      hull.circle(x, 0.5, 3.9).fill({ color: BRASS }).circle(x, 0.5, 2.5).fill({ color: TRIM });
    this.screw.position.set(-30, 0);
    this.g.addChild(...this.trail.map((b) => b.g), this.screw, hull);
    this.g.visible = false;
    stage.layer.addChild(this.g);
  }

  step(dt: number, still: boolean, css: number): void {
    const k = this.rare.step(dt, still);
    this.g.visible = k !== null;
    if (k === null) return;
    const ltr = this.rare.past % 2 === 0;
    const size = onScreen(FLYER_CSS, css, 30) / 56;
    // Its trail leaves with it.
    const off = 62 * size;
    this.g.position.set(
      -off + (this.width + 2 * off) * (ltr ? k : 1 - k),
      this.y + 5 * size * Math.sin(k * TAU * 2),
    );
    this.g.scale.set(ltr ? size : -size, size);
    this.g.rotation = (ltr ? 1 : -1) * 0.06 * Math.cos(k * TAU * 2);
    this.screw.scale.y = Math.cos((TAU * k * DIVE_MS) / 420);
    for (const { g, phase } of this.trail) {
      const p = ((k * DIVE_MS) / 1900 + phase) % 1;
      g.position.set(-34 - 22 * p, -14 * p);
      g.alpha = smooth(0, 0.2, p) * smooth(1, 0.5, p);
    }
  }

  rest(): void {
    this.rare.stop();
    this.g.visible = false;
  }
}

export const create: SkinLifeFactory = (stage): SkinLife => {
  const corals = new Bob(stage.ornaments);
  const shell = stage.centre === null ? null : new Shell(stage, stage.centre);
  const submarine = new Submarine(stage);
  let t = 0;
  return {
    step(dt, still) {
      t += dt;
      const css = stage.cssPerPx();
      corals.step(t, onScreen(3, css, 2.5), onScreen(3, css, 2.5));
      shell?.step(t, dt, still, css);
      submarine.step(dt, still, css);
    },
    rest() {
      corals.rest();
      shell?.rest();
      submarine.rest();
    },
  };
};
