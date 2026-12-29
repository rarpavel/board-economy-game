/**
 * Island plan I-M5 (island audit 3 C1): the island's «life» while the board is still, which is about 79 % of a match.
 * Ripples drift on open water, owners' flags sway, the token whose turn it is breathes, smoke rises from the tallest
 * buildings and a gull crosses the water now and then.
 *
 * Only transforms and alpha of objects drawn once move here: no Graphics is redrawn per frame and the island's
 * cached texture is never touched. The layer runs on its own slow clock (`LifeClock`, 30 fps, 15 in «Економія»),
 * never in «Менше руху» or «Без анімацій» and never in a hidden tab (ADR 0004, amendment of 20.12.2026). While
 * the motion queue or the camera runs the board's own ticker, they step this layer on their frames instead.
 * No randomness (Math.random is forbidden): phases come from cell indices and fixed sequences.
 */
import { Container, Graphics } from 'pixi.js';
import { ParticlePool } from './particles.ts';
import type { Point } from './path.ts';

export const LIFE_FPS = 30;
export const LIFE_FPS_ECONOMY = 15;

const TAU = Math.PI * 2;
/** A stalled tab or a long frame steps life by this much at most. */
const MAX_LIFE_STEP_MS = 100;
/** A step is due this much before its exact time: animation frames do not land on it to the ms. */
const FRAME_SLACK_MS = 8;

/** Ripples: two layers drifting opposite ways, alpha 0.25–0.5, cycles of 7 and 6 s. */
const RIPPLE_PERIOD_MS: readonly [number, number] = [7000, 6000];
const RIPPLE_DRIFT_PX = 6;
const RIPPLE_ALPHA_MIN = 0.25;
const RIPPLE_ALPHA_MAX = 0.5;
/** Ripples per layer (the cached island keeps its own 9 still ones). */
const RIPPLES = 9;
/**
 * Re-audit r2 H18: sizes of the motion on screen, in CSS px, whatever the canvas is scaled to (a phone's overview
 * shows the board at about 0.6 CSS px per canvas px): ripples drift 14 px, are 2 px thick and 24 px long.
 */
const RIPPLE_DRIFT_CSS = 14;
const RIPPLE_WIDTH_CSS = 2;
const RIPPLE_LENGTH_CSS = 24;

/** Bubbles in the deep (spec §25 З960): two layers rising 40 CSS px in 9 and 7 s, out of sight as they start again. */
const BUBBLE_PERIOD_MS: readonly [number, number] = [9000, 7000];
const BUBBLE_RISE_CSS = 40;
const BUBBLE_ALPHA = 0.55;
/** One small cluster: offset and radius of each bubble, for a ripple's 16 px of length. */
const BUBBLES: readonly (readonly [number, number, number])[] = [
  [4, 0, 2.6],
  [9, -5, 1.7],
  [5, -9, 1.2],
];

/** Re-audit r2 H18: foam along the cliff's foot breathes alpha 0.3 → 0.7 → 0.3 every 3 s, 3 CSS px wide. */
const FOAM_PERIOD_MS = 3000;
const FOAM_ALPHA_MIN = 0.3;
const FOAM_ALPHA_MAX = 0.7;
const FOAM_WIDTH_CSS = 3;

/** Flags sway with a phase per cell. */
const FLAG_PERIOD_MS = 1800;
const FLAG_SKEW = 0.12;
const FLAG_FOLD = 0.1;

/** The active token breathes: scale.y 1 → 1.04 and back (`breath`'s default; the layer uses BREATH_DEPTH_LIFE). */
const BREATH_PERIOD_MS = 1200;
const BREATH_DEPTH = 0.04;
/** Re-audit r2 H18: on the island it breathes 8 % deep, and the ring under it pulses alpha 0.55 → 1 with it. */
const BREATH_DEPTH_LIFE = 0.08;
const RING_ALPHA_MIN = 0.55;

/** Smoke: a puff from each of up to SMOKE_ROOFS roofs, rising and fading. */
const SMOKE_ROOFS = 3;
const SMOKE_EVERY_MS = 1400;
const SMOKE_MS = 2600;
const SMOKE_RISE_PX = 16;
const SMOKE_R = 2.2;
const SMOKE_ALPHA = 0.35;
const SMOKE_CAP = 12;
const SMOKE_CAP_LOW_POWER = 4;

/** Gull: crosses the water once every 20–30 s (a fixed sequence), in GULL_MS, flapping. */
const GULL_GAPS_MS: readonly number[] = [21000, 27000, 23000, 29000, 20000, 25000];
const GULL_FIRST_MS = 9000;
const GULL_MS = 7000;
const GULL_FLAP_MS = 520;

/** Offset and alpha of ripple layer `layer` at time `t` ms, drifting up to `drift` px either way. */
export function rippleAt(
  t: number,
  layer: 0 | 1,
  drift = RIPPLE_DRIFT_PX,
): { readonly dx: number; readonly alpha: number } {
  const w = (TAU * t) / RIPPLE_PERIOD_MS[layer];
  const dir = layer === 0 ? 1 : -1;
  const a = (1 + Math.sin(w + layer * 1.7)) / 2;
  return {
    dx: dir * drift * Math.sin(w),
    alpha: RIPPLE_ALPHA_MIN + (RIPPLE_ALPHA_MAX - RIPPLE_ALPHA_MIN) * a,
  };
}

/** Offset and alpha of bubble layer `layer` at time `t` ms, rising `rise` px in its period. */
export function bubblesAt(
  t: number,
  layer: 0 | 1,
  rise: number,
): { readonly dy: number; readonly alpha: number } {
  const k = (t / BUBBLE_PERIOD_MS[layer] + layer * 0.5) % 1;
  return { dy: rise * (0.5 - k), alpha: BUBBLE_ALPHA * Math.sin(Math.PI * k) };
}

/** Sway of the flag on cell `cell` at time `t` ms: a shear and a slight fold towards the pole. */
export function flagSway(
  t: number,
  cell: number,
): { readonly skew: number; readonly scaleX: number } {
  const w = (TAU * t) / FLAG_PERIOD_MS + cell * 0.9;
  return { skew: FLAG_SKEW * Math.sin(w), scaleX: 1 - FLAG_FOLD * ((1 + Math.sin(w * 2)) / 2) };
}

/** scale.y of the breathing token at time `t` ms: 1 at rest, up to 1 + `depth`. */
export function breath(t: number, depth = BREATH_DEPTH): number {
  return 1 + (depth * (1 - Math.cos((TAU * t) / BREATH_PERIOD_MS))) / 2;
}

/** Alpha of the active token's ground (its ring) at time `t` ms: 1 at rest, down to RING_ALPHA_MIN with the breath. */
export function ringPulse(t: number): number {
  return 1 - ((1 - RING_ALPHA_MIN) * (1 - Math.cos((TAU * t) / BREATH_PERIOD_MS))) / 2;
}

/** Alpha of the foam along the cliff's foot at time `t` ms. */
export function foamAlpha(t: number): number {
  const a = (1 - Math.cos((TAU * t) / FOAM_PERIOD_MS)) / 2;
  return FOAM_ALPHA_MIN + (FOAM_ALPHA_MAX - FOAM_ALPHA_MIN) * a;
}

/** Size in canvas px of `css` CSS px on screen at `cssPerPx`, never under `min` canvas px. */
export function onScreen(css: number, cssPerPx: number, min: number): number {
  return cssPerPx > 0 ? Math.max(min, css / cssPerPx) : min;
}

/**
 * Runs of `ring` (a closed outline) that show on open water: no point inside any of `hidden` (the island's top and
 * its cliff), so the foam never lies over the land.
 */
export function visibleRuns(
  ring: readonly Point[],
  hidden: readonly (readonly Point[])[],
): Point[][] {
  const shown = ring.map((p) => !hidden.some((h) => h.length > 2 && inside(h, p)));
  const start = shown.indexOf(false);
  if (start < 0) return ring.length > 1 ? [[...ring, ring[0] as Point]] : [];
  const runs: Point[][] = [];
  let run: Point[] = [];
  for (let k = 1; k <= ring.length; k++) {
    const i = (start + k) % ring.length;
    if (shown[i] === true) run.push(ring[i] as Point);
    else {
      if (run.length > 1) runs.push(run);
      run = [];
    }
  }
  if (run.length > 1) runs.push(run);
  return runs;
}

/** Wait before gull number `k` (0 = the first after the layer starts). */
export function gullGap(k: number): number {
  return k === 0 ? GULL_FIRST_MS : (GULL_GAPS_MS[(k - 1) % GULL_GAPS_MS.length] ?? GULL_FIRST_MS);
}

/** Point-in-polygon (even-odd). */
export function inside(poly: readonly Point[], p: Point): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i] as Point;
    const b = poly[j] as Point;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x)
      hit = !hit;
  }
  return hit;
}

/**
 * Spots for `n` ripples of layer `layer` on open water: outside `land` (the outermost shoal ring) and `margin` px
 * inside the canvas, spread on a fixed lattice so the same board always looks the same.
 */
export function rippleSpots(
  land: readonly Point[],
  width: number,
  height: number,
  n: number,
  layer: 0 | 1,
  margin: number,
  reach: { readonly left: number; readonly right: number } = { left: 0, right: 0 },
): Point[] {
  const spots: Point[] = [];
  for (let k = 0; spots.length < n && k < n * 40; k++) {
    const x = margin + ((k * 211 + layer * 97) % Math.max(1, width - 2 * margin));
    const y = margin + ((k * 127 + layer * 61 + 23) % Math.max(1, height - 2 * margin));
    const p = { x, y };
    // The whole stroke, as far as it drifts either way, stays off the land (re-audit r2 H18: longer ripples).
    if (
      land.length > 2 &&
      [p, { x: x - reach.left, y }, { x: x + reach.right, y }].some((q) => inside(land, q))
    )
      continue;
    if (spots.some((s) => Math.abs(s.x - x) < margin * 2 && Math.abs(s.y - y) < margin)) continue;
    spots.push(p);
  }
  return spots;
}

interface Puff {
  readonly g: Graphics;
  readonly from: Point;
  elapsed: number;
}

export interface LifeColors {
  readonly ripple: number;
  /** Re-audit r2 H18: the foam along the cliff's foot (the ripples' colour when absent). */
  readonly foam?: number;
  readonly smoke: number;
  readonly gull: number;
}

export class LifeLayer {
  /** Ripples, over the cached island's water and under everything standing on the island. */
  readonly water = new Container();
  /** Smoke and the gull, over the buildings and tokens. */
  readonly sky = new Container();
  private readonly ripples: [Container, Container] = [new Container(), new Container()];
  /** Re-audit r2 H18: foam along the cliff's foot (apart from the ripples: never on open water). */
  private readonly foam = new Graphics();
  /** Where the water was laid out last (`setWater`), so a new screen scale draws it again. */
  private shape: {
    readonly land: readonly Point[];
    readonly shore: readonly (readonly Point[])[];
    readonly foam: readonly Point[];
    readonly unit: number;
    /** The island floats in a starry sky: twinkling stars for ripples, no foam, a comet for the gull. */
    readonly sky: boolean;
    /** The island lies on the sea bed: bubbles for ripples, no foam, a fish for the gull. */
    readonly deep: boolean;
  } | null = null;
  /** CSS px per canvas px at the overview (`setScreen`); 0 = unknown, canvas sizes only. */
  private css = 0;
  private drift = RIPPLE_DRIFT_PX;
  private ground: Container | null = null;
  private flags: ReadonlyMap<number, Container> = new Map();
  private token: Container | null = null;
  private roofs: () => readonly Point[] = () => [];
  private readonly puffs: Puff[] = [];
  private readonly pool: ParticlePool<Graphics>;
  private smokeAt = 0;
  private readonly gull = new Graphics();
  private gulls = 0;
  private gullAt = 0;
  private gullFlight = -1;
  private gullOn = true;
  private smokeCap = SMOKE_CAP;
  private breathing = false;
  /** Time into the current breath: it starts from rest each time the board settles (no pop to mid-breath). */
  private breathT = 0;
  private width = 0;
  private height = 0;
  private colors: LifeColors | null = null;
  private t = 0;

  constructor(lowPower = false) {
    this.water.label = 'life-water';
    this.sky.label = 'life-sky';
    this.water.addChild(...this.ripples, this.foam);
    this.gull.visible = false;
    this.sky.addChild(this.gull);
    this.pool = new ParticlePool<Graphics>(
      () => {
        const g = new Graphics();
        g.visible = false;
        this.sky.addChildAt(g, 0);
        return g;
      },
      (g) => {
        g.visible = false;
      },
      lowPower,
    );
    this.setLowPower(lowPower);
  }

  setLowPower(lowPower: boolean): void {
    this.pool.setLowPower(lowPower);
    this.smokeCap = lowPower ? SMOKE_CAP_LOW_POWER : SMOKE_CAP;
  }

  /**
   * Draws the ripples once, on open water outside `land`, in `colors.ripple`, and the foam along `foam` (the cliff's
   * foot) where it shows past `shore` (the island's top and cliff outlines).
   */
  setWater(
    land: readonly Point[],
    width: number,
    height: number,
    unit: number,
    colors: LifeColors,
    shore: readonly (readonly Point[])[] = [],
    foam: readonly Point[] = [],
    sky = false,
    deep = false,
  ): void {
    this.width = width;
    this.height = height;
    this.colors = colors;
    this.shape = { land, shore, foam, unit, sky, deep };
    this.drawWater();
    this.gull.clear().scale.set(1);
    if (sky) this.drawComet(unit, colors.gull);
    else if (deep) this.drawFish(unit, colors.gull);
    else this.drawGull(unit, colors.gull);
    this.apply(false);
  }

  /** A comet flying to the right, its tail behind it; `stepGull` turns it for the way back. */
  private drawComet(unit: number, color: number): void {
    for (const [length, half, alpha] of [
      [34, 1.1, 0.25],
      [20, 1.6, 0.35],
    ] as const)
      this.gull
        .poly([-length * unit, -length * 0.32 * unit, 0, -half * unit, 0, half * unit], true)
        .fill({ color, alpha });
    this.gull.circle(0, 0, 2 * unit).fill({ color });
  }

  /** A small fish swimming to the right; `stepGull` turns it for the way back. */
  private drawFish(unit: number, color: number): void {
    this.gull
      .poly([-4 * unit, 0, -8.5 * unit, -3 * unit, -7.5 * unit, 0, -8.5 * unit, 3 * unit], true)
      .fill({ color, alpha: 0.8 })
      .ellipse(0, 0, 5.5 * unit, 2.6 * unit)
      .fill({ color, alpha: 0.8 });
  }

  private drawGull(unit: number, color: number): void {
    this.gull
      .moveTo(-6 * unit, 0)
      .quadraticCurveTo(-3 * unit, -3.5 * unit, 0, 0)
      .quadraticCurveTo(3 * unit, -3.5 * unit, 6 * unit, 0)
      .stroke({ width: Math.max(1, 0.7 * unit), color, alpha: 0.8, cap: 'round' });
  }

  /**
   * Re-audit r2 H18: CSS px per canvas px at the overview. Ripples and foam are sized and the ripples drift in CSS px
   * on screen, so a phone that shows the board small still sees them; drawn again when it changes.
   */
  setScreen(cssPerPx: number): void {
    // A few % either way (the camera's fit eases with the safe area) is not worth drawing the water again.
    if (!(cssPerPx > 0) || Math.abs(cssPerPx - this.css) < 0.04 * this.css) return;
    this.css = cssPerPx;
    this.drawWater();
    this.apply(false);
  }

  private drawWater(): void {
    const shape = this.shape;
    const colors = this.colors;
    if (shape === null || colors === null) return;
    const { land, unit } = shape;
    const margin = 16 * unit;
    const stroke = onScreen(RIPPLE_WIDTH_CSS, this.css, Math.max(1, 0.8 * unit));
    const length = onScreen(RIPPLE_LENGTH_CSS, this.css, 16 * unit);
    const calm = shape.sky || shape.deep;
    this.drift = calm ? 0 : onScreen(RIPPLE_DRIFT_CSS, this.css, RIPPLE_DRIFT_PX);
    this.ripples.forEach((layer, k) => {
      for (const c of layer.removeChildren()) c.destroy();
      const g = new Graphics();
      for (const p of rippleSpots(
        land,
        this.width,
        this.height,
        RIPPLES,
        k as 0 | 1,
        Math.max(margin, length),
        { left: this.drift, right: length + this.drift },
      )) {
        const s = (k === 0 ? 1 : 0.8) * (length / 16);
        if (shape.sky) {
          g.star(p.x, p.y, 4, 4.5 * s, 1.2 * s).fill({ color: colors.ripple });
          continue;
        }
        if (shape.deep) {
          for (const [dx, dy, r] of BUBBLES)
            g.circle(p.x + dx * s, p.y + dy * s, r * s).stroke({
              width: stroke * 0.8,
              color: colors.ripple,
            });
          continue;
        }
        g.moveTo(p.x, p.y)
          .quadraticCurveTo(p.x + 4 * s, p.y - 3 * s, p.x + 8 * s, p.y)
          .quadraticCurveTo(p.x + 12 * s, p.y + 3 * s, p.x + 16 * s, p.y)
          .stroke({ width: stroke, color: colors.ripple, cap: 'round' });
      }
      layer.addChild(g);
    });
    this.foam.clear();
    if (calm) return;
    const width = onScreen(FOAM_WIDTH_CSS, this.css, 1.2 * unit);
    for (const run of visibleRuns(shape.foam, shape.shore)) {
      this.foam.poly(
        run.flatMap((p) => [p.x, p.y]),
        false,
      );
    }
    this.foam.stroke({ width, color: colors.foam ?? colors.ripple, cap: 'round', join: 'round' });
  }

  /** Spec §25 З610: whether the gull comes; a skin's own life sends its own flyer instead. */
  setGull(on: boolean): void {
    this.gullOn = on;
    if (on) return;
    this.gull.visible = false;
    this.gullFlight = -1;
  }

  /** Owners' flag cloths, each pivoting on its pole top. */
  setFlags(flags: ReadonlyMap<number, Container>): void {
    this.flags = flags;
  }

  /** The token whose turn it is, and its ground (shadow and ring); the one before stands at rest again. */
  setToken(token: Container | null, ground: Container | null = null): void {
    if (token === this.token && ground === this.ground) return;
    if (this.token !== null && !this.token.destroyed) this.token.scale.y = this.token.scale.x;
    if (this.ground !== null && !this.ground.destroyed && this.breathing) this.ground.alpha = 1;
    this.token = token;
    this.ground = ground;
  }

  /** Where smoke may rise (roof tops, tallest buildings first); asked again before every puff. */
  setRoofs(roofs: () => readonly Point[]): void {
    this.roofs = roofs;
  }

  /**
   * One frame of life. `still`: nothing else moves the tokens now, so the active token may breathe; while the motion
   * queue plays, the hops own the tokens' scale.
   */
  step(dt: number, still: boolean): void {
    this.t += dt;
    // A breath starts from rest when the board settles (no pop to mid-breath), then runs on.
    this.breathT = this.breathing ? this.breathT + dt : dt;
    this.apply(still);
    this.stepSmoke(dt);
    this.stepGull(dt);
  }

  /** Everything back at rest (life switched off): no ripple drift, flags straight, the token at its own height. */
  rest(): void {
    for (const p of this.puffs.splice(0)) this.pool.release(p.g);
    this.gull.visible = false;
    this.gullFlight = -1;
    this.ripples.forEach((r) => {
      r.position.set(0);
      r.alpha = RIPPLE_ALPHA_MIN;
    });
    this.foam.alpha = FOAM_ALPHA_MIN;
    for (const f of this.flags.values()) {
      if (f.destroyed) continue;
      f.skew.x = 0;
      f.scale.x = 1;
    }
    if (this.token !== null && !this.token.destroyed) this.token.scale.y = this.token.scale.x;
    if (this.breathing && this.ground !== null && !this.ground.destroyed) this.ground.alpha = 1;
    this.breathing = false;
  }

  private apply(still: boolean): void {
    const rise = onScreen(BUBBLE_RISE_CSS, this.css, 20 * (this.shape?.unit ?? 1));
    this.ripples.forEach((r, k) => {
      if (this.shape?.deep === true) {
        const { dy, alpha } = bubblesAt(this.t, k as 0 | 1, rise);
        r.y = dy;
        r.alpha = alpha;
        return;
      }
      r.y = 0;
      const { dx, alpha } = rippleAt(this.t, k as 0 | 1, this.drift);
      r.x = dx;
      r.alpha = alpha;
    });
    for (const [cell, f] of this.flags) {
      if (f.destroyed) continue;
      const { skew, scaleX } = flagSway(this.t, cell);
      f.skew.x = skew;
      f.scale.x = scaleX;
    }
    this.foam.alpha = foamAlpha(this.t);
    const token = this.token !== null && !this.token.destroyed ? this.token : null;
    const ground = this.ground !== null && !this.ground.destroyed ? this.ground : null;
    if (still && token !== null && token.visible) {
      token.scale.y = token.scale.x * breath(this.breathT, BREATH_DEPTH_LIFE);
      if (ground !== null) ground.alpha = ringPulse(this.breathT);
      this.breathing = true;
    } else if (this.breathing) {
      // Something else moves the board now (camera, the queue): the token stands at its own height once.
      if (token !== null) token.scale.y = token.scale.x;
      if (ground !== null) ground.alpha = 1;
      this.breathing = false;
    }
  }

  private stepSmoke(dt: number): void {
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i] as Puff;
      p.elapsed += dt;
      const k = p.elapsed / SMOKE_MS;
      if (k >= 1) {
        this.pool.release(p.g);
        this.puffs.splice(i, 1);
        continue;
      }
      p.g.position.set(p.from.x + 3 * Math.sin(k * Math.PI), p.from.y - SMOKE_RISE_PX * k);
      p.g.scale.set(1 + 1.4 * k);
      p.g.alpha = SMOKE_ALPHA * (k < 0.15 ? k / 0.15 : (1 - k) / 0.85);
    }
    this.smokeAt += dt;
    if (this.smokeAt < SMOKE_EVERY_MS || this.colors === null) return;
    this.smokeAt = 0;
    for (const from of this.roofs().slice(0, SMOKE_ROOFS)) {
      if (this.puffs.length >= this.smokeCap) return;
      const g = this.pool.acquire();
      if (g === null) return;
      if (g.label !== 'life-smoke') {
        g.label = 'life-smoke';
        g.circle(0, 0, SMOKE_R).fill({ color: this.colors.smoke });
      }
      g.alpha = 0;
      g.position.set(from.x, from.y);
      g.visible = true;
      this.puffs.push({ g, from, elapsed: 0 });
    }
  }

  private stepGull(dt: number): void {
    if (this.width === 0 || !this.gullOn) return;
    if (this.gullFlight < 0) {
      this.gullAt += dt;
      if (this.gullAt < gullGap(this.gulls)) return;
      this.gullAt = 0;
      this.gullFlight = 0;
      this.gull.visible = true;
    }
    this.gullFlight += dt;
    const k = this.gullFlight / GULL_MS;
    if (k >= 1) {
      this.gullFlight = -1;
      this.gull.visible = false;
      this.gulls += 1;
      return;
    }
    // Over the far water, left to right on odd flights and back on even ones, with a slow bob.
    const ltr = this.gulls % 2 === 0;
    // A comet leaves with its whole tail (34 units), not only its head.
    const off = this.shape?.sky === true ? 40 * this.shape.unit : 20;
    const x = -off + (this.width + 2 * off) * (ltr ? k : 1 - k);
    const y = this.height * (0.08 + 0.04 * (this.gulls % 3)) + 6 * Math.sin(k * TAU);
    this.gull.position.set(x, y);
    if (this.shape?.sky === true || this.shape?.deep === true) {
      this.gull.scale.x = ltr ? 1 : -1;
      return;
    }
    this.gull.scale.y =
      0.55 + 0.45 * Math.abs(Math.sin((Math.PI * this.gullFlight) / GULL_FLAP_MS));
  }
}

/**
 * The slow clock of the life layer: an animation frame loop that steps and draws only once every 1/LIFE_FPS s
 * (1/LIFE_FPS_ECONOMY in «Економія»); the frames between cost a timestamp check and paint nothing. No timers: the
 * board animates on animation frames only (diorama.test.ts). Paused in a hidden tab. The caller does nothing on a
 * frame where the board's own ticker runs: that one steps the layer then.
 */
export class LifeClock {
  private on = false;
  private fps = LIFE_FPS;
  private frame: number | null = null;
  /** When the last step ran (0 = none since the start). */
  private last = 0;
  /** When the last animation frame came (0 = none since the start). */
  private prev = 0;
  private readonly tick: (dt: number) => void;
  private readonly onFrame: ((gap: number, now: number) => void) | undefined;

  /** `onFrame` gets the gap since the previous animation frame on each one, never across a pause (auto power). */
  constructor(tick: (dt: number) => void, onFrame?: (gap: number, now: number) => void) {
    this.tick = tick;
    this.onFrame = onFrame;
  }

  get running(): boolean {
    return this.frame !== null;
  }

  get rate(): number {
    return this.fps;
  }

  /** Runs while `on`, at the economy rate when `economy`. */
  set(on: boolean, economy: boolean): void {
    this.fps = economy ? LIFE_FPS_ECONOMY : LIFE_FPS;
    if (on === this.on) return;
    this.on = on;
    if (on) document.addEventListener('visibilitychange', this.onVisibility);
    else document.removeEventListener('visibilitychange', this.onVisibility);
    this.onVisibility();
  }

  destroy(): void {
    this.set(false, false);
  }

  private readonly onVisibility = (): void => {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    if (this.on && !document.hidden) {
      this.last = 0;
      this.prev = 0;
      this.frame = requestAnimationFrame(this.loop);
    }
  };

  private readonly loop = (now: number): void => {
    this.frame = requestAnimationFrame(this.loop);
    if (this.prev !== 0) this.onFrame?.(now - this.prev, now);
    this.prev = now;
    // The frame's report may have switched life off (auto power): the layer has rested, nothing more steps it.
    if (this.frame === null) return;
    // The first frame after a start or a hidden tab steps nothing: no jump after a pause.
    if (this.last === 0) {
      this.last = now;
      return;
    }
    // Half a display frame of slack, so 30 fps on a 60 Hz display steps every other frame, not every third.
    if (now - this.last < 1000 / this.fps - FRAME_SLACK_MS) return;
    const dt = Math.min(now - this.last, MAX_LIFE_STEP_MS);
    this.last = now;
    this.tick(dt);
  };
}
