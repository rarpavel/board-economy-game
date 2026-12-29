/**
 * Spec §25 З610, «Мерехтливий острів» (docs/product/fantasy-skin.md): the dragon asleep around the crystals breathes, they glimmer
 * as it snores and now and then it opens an eye; fireflies wander over the glade and the meadow, the clouds on the water
 * bob, and a small dragon flies by in the gull's place.
 */
import { Container, Graphics } from 'pixi.js';
import { colorNumber } from '../../design/tokens.ts';
import { onScreen } from '../life.ts';
import type { Point } from '../path.ts';
import {
  Bob,
  glow,
  near,
  smooth,
  sparkle,
  TAU,
  Warp,
  wave,
  type Rare,
  type SkinLife,
  type SkinLifeFactory,
  type SkinStage,
} from './kit.ts';

const BREATH_MS = 4400;
/** The dragon stirs for 4 s, first after 14 s, then every 26–38 s. */
const STIR_MS = 4000;
const STIR_GAPS_MS = [14000, 31000, 38000, 26000] as const;
/** A small dragon crosses the far water in 9 s, first after 6 s, then every 24–33 s. */
const FLIGHT_MS = 9000;
const FLIGHT_GAPS_MS = [6000, 27000, 33000, 24000] as const;
const FLAP_MS = 620;
const FLYER_CSS = 30;

const SKIN = colorNumber('life-dragon');
const EDGE = colorNumber('life-dragon-edge');
const EYE = colorNumber('life-dragon-eye');
const INK = colorNumber('ink');
const FLYER = colorNumber('life-flyer');
const FLYER_WING = colorNumber('life-flyer-wing');
const LIGHT = colorNumber('life-firefly');
const DREAM = colorNumber('life-dream');
const WHITE = colorNumber('card');

// Places on the centre picture (520 × 400 px, environment/centre.webp).
const FLANK: Point = { x: 388, y: 232 };
const BACK: Point = { x: 172, y: 205 };
const HEAD: Point = { x: 246, y: 272 };
const TAIL: Point = { x: 176, y: 262 };
const EYE_AT: Point = { x: 262, y: 284 };
const NOSE: Point = { x: 203, y: 278 };
/** The grass the dragon lies on does not move. */
const GROUND_FROM = 345;
const GROUND_TO = 300;
/** The points of the two tall crystals. */
const CRYSTALS: readonly (readonly number[])[] = [
  [263, 60, 290, 107, 284, 124, 252, 128, 230, 121, 229, 114],
  [181, 135, 190, 139, 212, 159, 208, 172, 186, 179, 171, 175, 175, 143],
];
const GLINTS: readonly Point[] = [
  { x: 263, y: 72 },
  { x: 184, y: 146 },
  { x: 341, y: 134 },
  { x: 250, y: 150 },
];

/** Where the dragon's picture is bent at (x, y): `breath` 0..1, `stir` 0..1 (awake), `t` for the tail. */
export function dragonAt(x: number, y: number, breath: number, stir: number, t: number): Point {
  const free = smooth(GROUND_FROM, GROUND_TO, y);
  if (free === 0) return { x: 0, y: 0 };
  const flank = near(FLANK, 62, x, y) * breath;
  const back = near(BACK, 42, x, y) * breath;
  const head = near(HEAD, 52, x, y);
  const tail = near(TAIL, 26, x, y) * stir * Math.sin((TAU * t) / 900);
  return {
    x: free * (9 * flank - 5 * back - 5 * head * stir + 9 * tail),
    y: free * (-15 * flank - 8 * back + head * (4 * breath - 13 * stir)),
  };
}

class Dragon {
  private readonly warp: Warp;
  private readonly crystals = new Graphics();
  private readonly glints = GLINTS.map((p) => {
    const g = sparkle(15, WHITE);
    g.position.set(p.x, p.y);
    return g;
  });
  private readonly eye = new Graphics();
  private readonly dreams = [0, 1, 2].map(() => {
    // A «z» of its snore.
    return new Graphics()
      .moveTo(-5, -6)
      .lineTo(5, -6)
      .lineTo(-5, 6)
      .lineTo(5, 6)
      .stroke({ width: 3, color: DREAM, cap: 'round', join: 'round' });
  });
  private odd = false;
  private readonly stir: Rare;

  constructor(stage: SkinStage, centre: NonNullable<SkinStage['centre']>) {
    this.stir = stage.rare('stir', STIR_GAPS_MS, STIR_MS);
    this.warp = new Warp(centre, stage.layer);
    for (const c of CRYSTALS) this.crystals.poly([...c], true).fill({ color: WHITE });
    this.eye
      .ellipse(0, 0, 20, 13)
      .fill({ color: SKIN })
      .ellipse(0, 0, 14, 12)
      .fill({ color: EYE })
      .stroke({ width: 3, color: INK })
      .ellipse(-3, 1, 3.6, 8)
      .fill({ color: INK })
      .circle(-1, -4, 2.4)
      .fill({ color: WHITE });
    this.warp.space.addChild(this.crystals, ...this.glints, this.eye, ...this.dreams);
  }

  step(t: number, dt: number, still: boolean, css: number): void {
    this.warp.show(true);
    const k = this.stir.step(dt, still);
    const awake = k === null ? 0 : smooth(0, 0.18, k) * smooth(1, 0.8, k);
    const breath = wave(t, BREATH_MS);
    const at = (x: number, y: number): Point => dragonAt(x, y, breath, awake, t);
    // The slow breath is bent on every second frame: half the work, and no eye sees the difference. Awake, on each.
    this.odd = !this.odd;
    if (this.odd || awake > 0) this.warp.bend(at);

    this.crystals.alpha = 0.45 * breath;
    this.glints.forEach((g, i) => {
      // One after another as the breath goes out, a full turn of the four every two breaths.
      const s = Math.max(0, Math.sin((TAU * t) / (BREATH_MS * 2) + (i * TAU) / GLINTS.length)) ** 6;
      g.scale.set(s);
      g.rotation = s * 0.5;
      g.visible = s > 0.02;
    });

    // The eye opens, looks around and blinks once.
    const blink = k === null ? 1 : 1 - near({ x: 0.55, y: 0 }, 0.025, k, 0);
    this.eye.visible = awake > 0.05;
    const e = at(EYE_AT.x, EYE_AT.y);
    this.eye.position.set(EYE_AT.x + e.x, EYE_AT.y + e.y);
    this.eye.scale.y = Math.max(0.08, awake * blink);

    // Letters of the snore rise from the nose, readable on a phone too.
    const size = onScreen(9, css * this.warp.space.scale.x, 15) / 12;
    this.dreams.forEach((g, i) => {
      const p = (t / (BREATH_MS * 1.5) + i / 3) % 1;
      const s = size * (0.45 + 0.6 * p);
      g.scale.set(s);
      g.position.set(NOSE.x - 24 - 100 * p + 7 * Math.sin(p * TAU), NOSE.y - 10 - 112 * p);
      g.rotation = 0.22 * Math.sin(p * TAU);
      g.alpha = smooth(0, 0.15, p) * smooth(1, 0.65, p) * (1 - awake) * 0.85;
    });
  }

  rest(): void {
    this.warp.show(false);
    this.stir.stop();
  }
}

/** Fireflies: by the glade's tiles (cells 1, 3, 4) and here and there over the meadow. */
const GLADE = [1, 3, 4] as const;
const PER_TILE = 3;
const MEADOW = 6;

export function fireflyHomes(geo: SkinStage['geo']): Point[] {
  const c = geo.centre;
  const towards = (i: number, k: number): Point => {
    const p = geo.cells[i] ?? c;
    return { x: p.x + (c.x - p.x) * k, y: p.y + (c.y - p.y) * k };
  };
  return [
    ...GLADE.flatMap((i) => Array.from({ length: PER_TILE }, (_, k) => towards(i, 0.1 + 0.13 * k))),
    ...Array.from({ length: MEADOW }, (_, k) => towards(7 + k * 4, 0.42 + 0.08 * (k % 3))),
  ];
}

class Fireflies {
  private readonly homes: readonly Point[];
  private readonly flies: readonly Graphics[];

  constructor(stage: SkinStage) {
    this.homes = fireflyHomes(stage.geo);
    this.flies = this.homes.map(() => glow(10, LIGHT));
    stage.layer.addChild(...this.flies);
  }

  step(t: number, css: number): void {
    const size = onScreen(8, css, 7.5) / 10;
    const reach = onScreen(17, css, 14);
    this.flies.forEach((g, k) => {
      const home = this.homes[k] as Point;
      const a = k * 2.4;
      g.position.set(
        home.x +
          reach * (Math.sin((TAU * t) / 9100 + a) + 0.5 * Math.sin((TAU * t) / 3700 + 2 * a)),
        home.y +
          0.6 * reach * (Math.cos((TAU * t) / 7300 + a) + 0.5 * Math.sin((TAU * t) / 4300 + a)),
      );
      // Each lights up and goes out in its own time.
      const lit = smooth(0.25, 0.8, wave(t + k * 1370, 3100 + (k % 4) * 420));
      g.alpha = lit;
      g.scale.set(size * (0.6 + 0.4 * lit));
    });
  }
}

/** A small dragon on its way over the far water. */
class Flyer {
  private readonly g = new Container();
  private readonly wings: readonly [Graphics, Graphics];
  private readonly rare: Rare;
  private readonly width: number;
  /** Over the water between the canvas's top and the island, nearer the island on a tall phone canvas. */
  private readonly y: number;

  constructor(stage: SkinStage) {
    this.rare = stage.rare('flight', FLIGHT_GAPS_MS, FLIGHT_MS);
    this.width = stage.width;
    const shore = Math.min(...stage.geo.shore.map((p) => p.y));
    this.y = Math.max(stage.height * 0.09, shore * 0.72);
    const wing = (color: number): Graphics =>
      new Graphics()
        .poly([-5, 0, -13, -17, -5, -13, 0, -18, 3, -10, 6, 0], true)
        .fill({ color })
        .stroke({ width: 1, color: EDGE, join: 'round' });
    const far = wing(FLYER);
    far.position.set(3, -1);
    const near = wing(FLYER_WING);
    const body = new Graphics()
      .moveTo(-24, -5)
      .quadraticCurveTo(-14, 6, 0, 5)
      .quadraticCurveTo(10, 5, 12, -2)
      .quadraticCurveTo(4, -6, -5, -3)
      .quadraticCurveTo(-15, 0, -24, -5)
      .fill({ color: FLYER })
      .ellipse(15, -5, 6, 4.6)
      .fill({ color: FLYER })
      .ellipse(20, -3.6, 3.4, 2.6)
      .fill({ color: FLYER })
      .poly([12, -8, 8, -14, 15, -9.5], true)
      .fill({ color: EYE })
      .circle(16.4, -6, 1.3)
      .fill({ color: INK });
    this.wings = [far, near];
    this.g.addChild(far, body, near);
    this.g.visible = false;
    stage.layer.addChild(this.g);
  }

  step(dt: number, still: boolean, css: number): void {
    const k = this.rare.step(dt, still);
    this.g.visible = k !== null;
    if (k === null) return;
    const ltr = this.rare.past % 2 === 0;
    const size = onScreen(FLYER_CSS, css, 26) / 46;
    const off = 30 * size;
    this.g.position.set(
      -off + (this.width + 2 * off) * (ltr ? k : 1 - k),
      this.y + 10 * size * Math.sin(k * TAU * 1.5),
    );
    this.g.scale.set(ltr ? size : -size, size);
    this.g.rotation = (ltr ? 1 : -1) * 0.12 * Math.cos(k * TAU * 1.5);
    const flap = Math.cos((TAU * k * FLIGHT_MS) / FLAP_MS);
    this.wings.forEach((w, i) => (w.scale.y = 0.25 + 0.75 * flap + i * 0.05));
  }

  rest(): void {
    this.rare.stop();
    this.g.visible = false;
  }
}

export const create: SkinLifeFactory = (stage): SkinLife => {
  const clouds = new Bob(stage.ornaments);
  const dragon = stage.centre === null ? null : new Dragon(stage, stage.centre);
  const fireflies = new Fireflies(stage);
  const flyer = new Flyer(stage);
  let t = 0;
  return {
    step(dt, still) {
      t += dt;
      const css = stage.cssPerPx();
      clouds.step(t, onScreen(9, css, 8), onScreen(2.5, css, 2));
      dragon?.step(t, dt, still, css);
      fireflies.step(t, css);
      flyer.step(dt, still, css);
    },
    rest() {
      clouds.rest();
      dragon?.rest();
      flyer.rest();
    },
  };
};
