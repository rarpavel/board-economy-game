/**
 * Spec §25 З622, «Мідна гавань» (docs/product/steam-skin.md): the big boiler breathes and puffs, its clock runs, now and then it
 * lets off steam and the hands spin round; the ornaments on the water bob and an airship sails by in the gull's place.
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

const BREATH_MS = 3600;
/** The boiler lets off steam for 3.6 s, first after 13 s, then every 27–39 s. */
const BLOW_MS = 3600;
const BLOW_GAPS_MS = [13000, 32000, 39000, 27000] as const;
/** An airship crosses the far water in 13 s, first after 5 s, then every 25–34 s. */
const FLIGHT_MS = 13000;
const FLIGHT_GAPS_MS = [5000, 28000, 34000, 25000] as const;
const FLYER_CSS = 34;
/** One turn of the minute hand, and how many turns more it makes while the boiler blows. */
const HOUR_MS = 48000;
const SPIN_TURNS = 2;

const DIAL = colorNumber('life-dial');
const HAND = colorNumber('life-hand');
const BRASS = colorNumber('life-brass');
const ENVELOPE = colorNumber('life-airship');
const HULL = colorNumber('life-gondola');
const STEAM = colorNumber('card');

// Places on the centre picture (520 × 400 px, environment/centre.webp).
const BOILER: Point = { x: 260, y: 185 };
const KEY: Point = { x: 260, y: 30 };
const CLOCK: Point = { x: 260, y: 232.5 };
const CHIMNEYS: readonly Point[] = [
  { x: 193, y: 56 },
  { x: 326, y: 68 },
];
/** The boiler's red foot and the street under it do not move. */
const FOOT_FROM = 275;
const FOOT_TO = 215;
const PUFFS = 4;

/** Where the boiler's picture is bent at (x, y): `breath` 0..1, `blow` 0..1 (letting off steam), `t` for its shake. */
export function boilerAt(x: number, y: number, breath: number, blow: number, t: number): Point {
  const free = smooth(FOOT_FROM, FOOT_TO, y);
  if (free === 0) return { x: 0, y: 0 };
  const belly = near(BOILER, 85, x, y) * (breath + 1.6 * blow);
  const key = near(KEY, 70, x, y) * blow * Math.sin((TAU * t) / 170);
  return {
    x: free * (0.05 * (x - BOILER.x) * belly + 3.5 * key),
    y: free * (-3 * belly),
  };
}

/** Turns of the minute hand by `t` ms after `past` blows, `k` 0..1 into the one under way: no jump when it ends. */
export function clockTurns(t: number, past: number, k: number | null): number {
  return t / HOUR_MS + SPIN_TURNS * (past + (k === null ? 0 : smooth(0.05, 0.95, k)));
}

class Boiler {
  private readonly warp: Warp;
  private readonly clock = new Container();
  private readonly hour: Graphics;
  private readonly minute: Graphics;
  private readonly puffs = CHIMNEYS.flatMap((at, c) =>
    Array.from({ length: PUFFS }, (_, k) => ({
      at,
      phase: k / PUFFS + c * 0.13,
      // Away from the key between the chimneys.
      side: c === 0 ? -1 : 1,
      g: new Graphics()
        .circle(0, 0, 11)
        .fill({ color: STEAM })
        .circle(9, 3, 8)
        .fill({ color: STEAM })
        .circle(-8, 4, 7)
        .fill({ color: STEAM }),
    })),
  );
  private odd = false;
  private readonly blow: Rare;

  constructor(stage: SkinStage, centre: NonNullable<SkinStage['centre']>) {
    this.blow = stage.rare('blow', BLOW_GAPS_MS, BLOW_MS);
    this.warp = new Warp(centre, stage.layer);
    const hand = (length: number, width: number): Graphics =>
      new Graphics().roundRect(-width / 2, -length, width, length, 1).fill({ color: HAND });
    this.hour = hand(15, 5.5);
    this.minute = hand(20, 4);
    // Its own dial over the painted hands, inside the ring of dots, and the tip of the long one.
    this.clock.addChild(
      new Graphics()
        .circle(0, 0, 21.8)
        .fill({ color: DIAL })
        .circle(20.5, -11.5, 4)
        .fill({ color: DIAL }),
      this.hour,
      this.minute,
      new Graphics().circle(0, 0, 4).fill({ color: BRASS }),
    );
    this.clock.position.set(CLOCK.x, CLOCK.y);
    this.warp.space.addChild(this.clock, ...this.puffs.map((p) => p.g));
  }

  step(t: number, dt: number, still: boolean, css: number): void {
    this.warp.show(true);
    const k = this.blow.step(dt, still);
    const blow = k === null ? 0 : smooth(0, 0.15, k) * smooth(1, 0.7, k);
    const breath = wave(t, BREATH_MS);
    const at = (x: number, y: number): Point => boilerAt(x, y, breath, blow, t);
    // The slow breath is bent on every second frame: half the work, and no eye sees the difference.
    this.odd = !this.odd;
    if (this.odd || blow > 0) this.warp.bend(at);

    const c = at(CLOCK.x, CLOCK.y);
    this.clock.position.set(CLOCK.x + c.x, CLOCK.y + c.y);
    const turns = clockTurns(t, this.blow.past, k);
    this.minute.rotation = TAU * (turns + 1 / 6);
    this.hour.rotation = TAU * ((turns + 1 / 6) / 12 + 10 / 12);

    const size = onScreen(5, css * this.warp.space.scale.x, 13) / 12;
    // Bigger puffs on a phone also go further, so the key stays in sight.
    const go = Math.max(1, size);
    for (const { g, at: top, phase, side } of this.puffs) {
      const p = (t / 5200 + phase) % 1;
      const m = at(top.x, top.y);
      g.position.set(
        top.x + m.x + side * (22 + 18 * blow) * go * p + 4 * Math.sin(p * TAU),
        top.y + m.y - (46 + 26 * blow) * go * p,
      );
      g.scale.set(size * (0.45 + 0.8 * p) * (1 + 0.35 * blow));
      g.alpha = smooth(0, 0.12, p) * smooth(1, 0.45, p) * (0.6 + 0.35 * blow);
    }
  }

  rest(): void {
    this.warp.show(false);
    this.blow.stop();
  }
}

/** An airship of the ornaments' colours on its way over the far water. */
class Flyer {
  private readonly g = new Container();
  private readonly screw = new Graphics().ellipse(0, 0, 1.4, 7).fill({ color: BRASS });
  private readonly rare: Rare;
  private readonly width: number;
  /** Over the water between the canvas's top and the island, nearer the island on a tall phone canvas. */
  private readonly y: number;

  constructor(stage: SkinStage) {
    this.rare = stage.rare('flight', FLIGHT_GAPS_MS, FLIGHT_MS);
    this.width = stage.width;
    const shore = Math.min(...stage.geo.shore.map((p) => p.y));
    this.y = Math.max(stage.height * 0.09, shore * 0.72);
    const hull = new Graphics()
      .poly([-20, -4, -31, -14, -26, -3, -31, 8, -20, 1], true)
      .fill({ color: DIAL })
      .ellipse(0, -3, 25, 11.5)
      .fill({ color: ENVELOPE })
      .ellipse(0, -7, 17, 4)
      .fill({ color: STEAM, alpha: 0.28 })
      .rect(-9, -13.6, 2.4, 21.2)
      .fill({ color: DIAL })
      .rect(7, -13.6, 2.4, 21.2)
      .fill({ color: DIAL })
      .ellipse(23.5, -3, 2.6, 4)
      .fill({ color: BRASS })
      .roundRect(-9, 11, 18, 7, 3)
      .fill({ color: HULL })
      .rect(-7, 8, 1.4, 4)
      .fill({ color: HULL })
      .rect(5.6, 8, 1.4, 4)
      .fill({ color: HULL })
      .circle(-3, 14, 1.5)
      .fill({ color: DIAL })
      .circle(3, 14, 1.5)
      .fill({ color: DIAL });
    this.screw.position.set(-11, 14.5);
    this.g.addChild(this.screw, hull);
    this.g.visible = false;
    stage.layer.addChild(this.g);
  }

  step(dt: number, still: boolean, css: number): void {
    const k = this.rare.step(dt, still);
    this.g.visible = k !== null;
    if (k === null) return;
    const ltr = this.rare.past % 2 === 0;
    const size = onScreen(FLYER_CSS, css, 30) / 56;
    const off = 34 * size;
    this.g.position.set(
      -off + (this.width + 2 * off) * (ltr ? k : 1 - k),
      this.y + 5 * size * Math.sin(k * TAU * 2),
    );
    this.g.scale.set(ltr ? size : -size, size);
    this.g.rotation = (ltr ? 1 : -1) * 0.05 * Math.cos(k * TAU * 2);
    this.screw.scale.y = Math.cos((TAU * k * FLIGHT_MS) / 420);
  }

  rest(): void {
    this.rare.stop();
    this.g.visible = false;
  }
}

export const create: SkinLifeFactory = (stage): SkinLife => {
  const ornaments = new Bob(stage.ornaments);
  const boiler = stage.centre === null ? null : new Boiler(stage, stage.centre);
  const flyer = new Flyer(stage);
  let t = 0;
  return {
    step(dt, still) {
      t += dt;
      const css = stage.cssPerPx();
      ornaments.step(t, onScreen(6, css, 5), onScreen(3, css, 2.5));
      boiler?.step(t, dt, still, css);
      flyer.step(dt, still, css);
    },
    rest() {
      ornaments.rest();
      boiler?.rest();
      flyer.rest();
    },
  };
};
