/**
 * Spec §25 З611, «Далека колонія» (docs/product/space-skin.md): the ringed planet floats and sways over the greenhouse,
 * the pods' lamps blink, landing lights run around the square, crystals glint, a cargo ship crosses the sky in the
 * comet's place and now and then a few meteors fall beside the plateau.
 */
import { Container, Graphics } from 'pixi.js';
import { colorNumber } from '../../design/tokens.ts';
import { inside, onScreen } from '../life.ts';
import type { Point } from '../path.ts';
import {
  Bob,
  glow,
  type Rare,
  smooth,
  sparkle,
  TAU,
  Warp,
  wave,
  type SkinLife,
  type SkinLifeFactory,
  type SkinStage,
} from './kit.ts';

/** The planet rises and sinks in 6 s and sways in 9 s. */
const FLOAT_MS = 6000;
const SWAY_MS = 9000;
const FLOAT_PX = 9;
const SWAY = 0.075;

// Places on the centre picture (520 × 400 px, environment/centre.webp).
const PLANET: Point = { x: 260, y: 93 };
/** The planet moves whole down to here; the dome under it stays. */
const PLANET_TO = 152;
const DOME_FROM = 178;
const LAMPS: readonly Point[] = [
  { x: 131, y: 309 },
  { x: 388, y: 310 },
];
const GLINTS: readonly Point[] = [
  { x: 92, y: 243 },
  { x: 434, y: 236 },
  { x: 107, y: 236 },
  { x: 416, y: 238 },
];

const WARM = colorNumber('life-warm');
const COLD = colorNumber('life-cold');
const RED = colorNumber('life-red');
const INK = colorNumber('ink');
const WHITE = colorNumber('card');
const HULL = colorNumber('life-hull');

/** Where the greenhouse's picture is bent at (x, y) at time `t` ms: only the planet and its ring move. */
export function planetAt(x: number, y: number, t: number): Point {
  const free = smooth(DOME_FROM, PLANET_TO, y);
  if (free === 0) return { x: 0, y: 0 };
  const turn = SWAY * Math.sin((TAU * t) / SWAY_MS);
  return {
    x: -free * (y - PLANET.y) * turn,
    y: free * ((x - PLANET.x) * turn - FLOAT_PX * wave(t, FLOAT_MS)),
  };
}

class Greenhouse {
  private readonly warp: Warp;
  private readonly lamps: readonly Graphics[];
  private readonly glints: readonly Graphics[];
  private odd = false;

  constructor(stage: SkinStage, centre: NonNullable<SkinStage['centre']>) {
    this.warp = new Warp(centre, stage.layer);
    this.lamps = LAMPS.map((p) => {
      const g = glow(20, COLD);
      g.position.set(p.x, p.y);
      return g;
    });
    this.glints = GLINTS.map((p) => {
      const g = sparkle(17, WHITE);
      g.position.set(p.x, p.y);
      return g;
    });
    this.warp.space.addChild(...this.lamps, ...this.glints);
  }

  step(t: number): void {
    this.warp.show(true);
    // So slow a sway is bent on every second frame: half the work, and no eye sees the difference.
    this.odd = !this.odd;
    if (this.odd) this.warp.bend((x, y) => planetAt(x, y, t));
    this.lamps.forEach((g, k) => {
      g.alpha = 0.15 + 0.85 * smooth(0.35, 0.75, wave(t + k * 1300, 2600));
    });
    this.glints.forEach((g, k) => {
      const s = Math.max(0, Math.sin((TAU * t) / 8800 + (k * TAU) / GLINTS.length)) ** 6;
      g.scale.set(s);
      g.rotation = s * 0.5;
      g.visible = s > 0.02;
    });
  }

  rest(): void {
    this.warp.show(false);
  }
}

const LANDING_LIGHTS = 16;
/** Deep enough to read on the pale square. */
const LIGHT_COLORS = [colorNumber('life-landing-cold'), colorNumber('life-landing-warm')] as const;
const LAP_MS = 6400;

/** Landing lights along the edge of the square, a wave of light running around it. */
class LandingLights {
  private readonly lights: readonly Graphics[];

  constructor(stage: SkinStage) {
    const { plaza, centre } = stage.geo;
    this.lights = Array.from({ length: LANDING_LIGHTS }, (_, k) => {
      const p = plaza[Math.floor((k * plaza.length) / LANDING_LIGHTS)] ?? centre;
      const g = glow(10, LIGHT_COLORS[k % 2 === 0 ? 0 : 1]);
      // A little inside the edge, so half of a light never hides under a tile.
      g.position.set(p.x + (centre.x - p.x) * 0.045, p.y + (centre.y - p.y) * 0.045);
      return g;
    });
    stage.layer.addChild(...this.lights);
  }

  step(t: number, css: number): void {
    const size = onScreen(7, css, 6.5) / 10;
    this.lights.forEach((g, k) => {
      const behind = (((t / LAP_MS - k / LANDING_LIGHTS) % 1) + 1) % 1;
      const lit = (1 - smooth(0, 0.45, behind)) * smooth(0, 0.02, behind);
      g.alpha = 0.3 + 0.7 * lit;
      g.scale.set(size * (0.75 + 0.4 * lit));
    });
  }
}

/** A cargo ship crosses the far sky in 11 s, first after 5 s, then every 23–32 s. */
const SHIP_MS = 11000;
const SHIP_GAPS_MS = [5000, 26000, 32000, 23000] as const;
const SHIP_CSS = 32;

class Ship {
  private readonly g = new Container();
  private readonly flame = new Graphics();
  private readonly lamp = glow(5, RED);
  private readonly rare: Rare;
  private readonly width: number;
  private readonly y: number;

  constructor(stage: SkinStage) {
    this.rare = stage.rare('ship', SHIP_GAPS_MS, SHIP_MS);
    this.width = stage.width;
    // In the sky between the canvas's top and the plateau, nearer the plateau on a tall phone canvas.
    const shore = Math.min(...stage.geo.shore.map((p) => p.y));
    this.y = Math.max(stage.height * 0.09, shore * 0.7);
    this.flame
      .poly([0, -3.2, -16, 0, 0, 3.2], true)
      .fill({ color: WARM, alpha: 0.75 })
      .poly([0, -1.8, -8, 0, 0, 1.8], true)
      .fill({ color: WHITE });
    this.flame.position.set(-19, 0);
    const hull = new Graphics()
      // Two containers on its back, the fin, then the hull with its cabin.
      .roundRect(-14, -10, 9, 7, 1.5)
      .fill({ color: LIGHT_COLORS[1] })
      .roundRect(-4, -10, 9, 7, 1.5)
      .fill({ color: COLD })
      .poly([-19, -2, -24, -11, -13, -4], true)
      .fill({ color: colorNumber('life-fin') })
      .roundRect(-20, -5, 34, 10, 5)
      .fill({ color: HULL })
      .ellipse(12, -0.5, 11, 5)
      .fill({ color: HULL })
      .rect(-18, 2, 32, 1.8)
      .fill({ color: RED })
      .ellipse(14, -2, 4.4, 2.4)
      .fill({ color: INK });
    this.lamp.position.set(-24, -11);
    this.g.addChild(this.flame, hull, this.lamp);
    this.g.visible = false;
    stage.layer.addChild(this.g);
  }

  step(dt: number, still: boolean, css: number): void {
    const k = this.rare.step(dt, still);
    this.g.visible = k !== null;
    if (k === null) return;
    const ltr = this.rare.past % 2 === 0;
    const size = onScreen(SHIP_CSS, css, 28) / 47;
    const off = 36 * size;
    this.g.position.set(
      -off + (this.width + 2 * off) * (ltr ? k : 1 - k),
      this.y + 5 * size * Math.sin(k * TAU * 1.5),
    );
    this.g.scale.set(ltr ? size : -size, size);
    const ms = k * SHIP_MS;
    this.flame.scale.x = 0.8 + 0.25 * Math.sin((TAU * ms) / 190);
    this.lamp.alpha = wave(ms, 900) > 0.5 ? 1 : 0.1;
  }

  rest(): void {
    this.rare.stop();
    this.g.visible = false;
  }
}

/** Three meteors one after another in 2.4 s, first after 11 s, then every 17–29 s. */
const SHOWER_MS = 2400;
const SHOWER_GAPS_MS = [11000, 22000, 29000, 17000] as const;
const METEORS = 3;
const METEOR_SHARE = 0.4;
const STEPS = 40;

/** Paths of meteors: from the sky's edge down and inwards, ending well before the plateau (`land`). */
export function meteorPaths(
  land: readonly Point[],
  width: number,
  height: number,
): readonly { readonly from: Point; readonly to: Point }[] {
  const starts: readonly (readonly [number, number, number])[] = [
    [0.04, 0.02, 1],
    [0.97, 0.03, -1],
    [0.2, 0, 1],
    [0.8, 0.01, -1],
    [0.01, 0.12, 1],
    [0.99, 0.14, -1],
  ];
  return starts.flatMap(([fx, fy, dir]) => {
    const from = { x: width * fx, y: height * fy };
    const reach = Math.min(width, height) * 0.55;
    const at = (k: number): Point => ({
      x: from.x + dir * reach * k,
      y: from.y + reach * 0.55 * k,
    });
    let k = 0;
    while (k < STEPS && !inside(land, at((k + 1) / STEPS))) k++;
    const run = (k / STEPS) * 0.85;
    // Too close to the plateau to be seen as a flight.
    return run < 0.25 ? [] : [{ from, to: at(run) }];
  });
}

class Meteors {
  private readonly rare: Rare;
  private readonly paths: ReturnType<typeof meteorPaths>;
  private readonly streaks: readonly Graphics[];

  constructor(stage: SkinStage) {
    this.rare = stage.rare('meteors', SHOWER_GAPS_MS, SHOWER_MS);
    this.paths = meteorPaths(stage.geo.shoal[0] ?? stage.geo.shore, stage.width, stage.height);
    this.streaks = Array.from({ length: METEORS }, () => {
      const g = new Graphics()
        .poly([0, -2.2, -46, 0, 0, 2.2], true)
        .fill({ color: COLD, alpha: 0.55 })
        .poly([0, -1.5, -24, 0, 0, 1.5], true)
        .fill({ color: WHITE, alpha: 0.8 })
        .circle(0, 0, 2.6)
        .fill({ color: WHITE });
      g.visible = false;
      return g;
    });
    stage.layer.addChild(...this.streaks);
  }

  step(dt: number, still: boolean, css: number): void {
    const k = this.rare.step(dt, still);
    const size = onScreen(48, css, 48) / 46;
    this.streaks.forEach((g, i) => {
      const path = this.paths[(this.rare.past * METEORS + i) % Math.max(1, this.paths.length)];
      const p = k === null ? -1 : (k - i * ((1 - METEOR_SHARE) / (METEORS - 1))) / METEOR_SHARE;
      g.visible = path !== undefined && p > 0 && p < 1;
      if (path === undefined || !g.visible) return;
      const { from, to } = path;
      g.position.set(from.x + (to.x - from.x) * p, from.y + (to.y - from.y) * p);
      g.rotation = Math.atan2(to.y - from.y, to.x - from.x);
      g.alpha = smooth(0, 0.2, p) * smooth(1, 0.55, p);
      g.scale.set(size * (1 - 0.35 * i * 0.5));
    });
  }

  rest(): void {
    this.rare.stop();
    for (const g of this.streaks) g.visible = false;
  }
}

export const create: SkinLifeFactory = (stage): SkinLife => {
  const drift = new Bob(stage.ornaments);
  const lights = new LandingLights(stage);
  const greenhouse = stage.centre === null ? null : new Greenhouse(stage, stage.centre);
  const meteors = new Meteors(stage);
  const ship = new Ship(stage);
  let t = 0;
  return {
    step(dt, still) {
      t += dt;
      const css = stage.cssPerPx();
      drift.step(t, onScreen(7, css, 6), onScreen(4, css, 3));
      lights.step(t, css);
      greenhouse?.step(t);
      meteors.step(dt, still, css);
      ship.step(dt, still, css);
    },
    rest() {
      drift.rest();
      greenhouse?.rest();
      meteors.rest();
      ship.rest();
    },
  };
};
