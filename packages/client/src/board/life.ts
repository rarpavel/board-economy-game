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
const RIPPLES = 7;

/** Flags sway with a phase per cell. */
const FLAG_PERIOD_MS = 1800;
const FLAG_SKEW = 0.12;
const FLAG_FOLD = 0.1;

/** The active token breathes: scale.y 1 → 1.04 and back. */
const BREATH_PERIOD_MS = 1200;
const BREATH_DEPTH = 0.04;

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

/** Offset and alpha of ripple layer `layer` at time `t` ms. */
export function rippleAt(t: number, layer: 0 | 1): { readonly dx: number; readonly alpha: number } {
  const w = (TAU * t) / RIPPLE_PERIOD_MS[layer];
  const dir = layer === 0 ? 1 : -1;
  const a = (1 + Math.sin(w + layer * 1.7)) / 2;
  return {
    dx: dir * RIPPLE_DRIFT_PX * Math.sin(w),
    alpha: RIPPLE_ALPHA_MIN + (RIPPLE_ALPHA_MAX - RIPPLE_ALPHA_MIN) * a,
  };
}

/** Sway of the flag on cell `cell` at time `t` ms: a shear and a slight fold towards the pole. */
export function flagSway(
  t: number,
  cell: number,
): { readonly skew: number; readonly scaleX: number } {
  const w = (TAU * t) / FLAG_PERIOD_MS + cell * 0.9;
  return { skew: FLAG_SKEW * Math.sin(w), scaleX: 1 - FLAG_FOLD * ((1 + Math.sin(w * 2)) / 2) };
}

/** scale.y of the breathing token at time `t` ms: 1 at rest, up to 1 + BREATH_DEPTH. */
export function breath(t: number): number {
  return 1 + (BREATH_DEPTH * (1 - Math.cos((TAU * t) / BREATH_PERIOD_MS))) / 2;
}

/** Wait before gull number `k` (0 = the first after the layer starts). */
export function gullGap(k: number): number {
  return k === 0 ? GULL_FIRST_MS : (GULL_GAPS_MS[(k - 1) % GULL_GAPS_MS.length] ?? GULL_FIRST_MS);
}

/** Point-in-polygon (even-odd). */
function inside(poly: readonly Point[], p: Point): boolean {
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
): Point[] {
  const spots: Point[] = [];
  for (let k = 0; spots.length < n && k < n * 40; k++) {
    const x = margin + ((k * 211 + layer * 97) % Math.max(1, width - 2 * margin));
    const y = margin + ((k * 127 + layer * 61 + 23) % Math.max(1, height - 2 * margin));
    const p = { x, y };
    if (land.length > 2 && inside(land, p)) continue;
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
  readonly smoke: number;
  readonly gull: number;
}

export class LifeLayer {
  /** Ripples, over the cached island's water and under everything standing on the island. */
  readonly water = new Container();
  /** Smoke and the gull, over the buildings and tokens. */
  readonly sky = new Container();
  private readonly ripples: [Container, Container] = [new Container(), new Container()];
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
  private smokeCap = SMOKE_CAP;
  private breathing = false;
  private width = 0;
  private height = 0;
  private colors: LifeColors | null = null;
  private t = 0;

  constructor(lowPower = false) {
    this.water.label = 'life-water';
    this.sky.label = 'life-sky';
    this.water.addChild(...this.ripples);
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

  /** Draws the ripples once, on open water outside `land`, in `colors.ripple`. */
  setWater(
    land: readonly Point[],
    width: number,
    height: number,
    unit: number,
    colors: LifeColors,
  ): void {
    this.width = width;
    this.height = height;
    this.colors = colors;
    const margin = 16 * unit;
    this.ripples.forEach((layer, k) => {
      for (const c of layer.removeChildren()) c.destroy();
      const g = new Graphics();
      for (const p of rippleSpots(land, width, height, RIPPLES, k as 0 | 1, margin)) {
        const s = k === 0 ? unit : 0.8 * unit;
        g.moveTo(p.x, p.y)
          .quadraticCurveTo(p.x + 4 * s, p.y - 3 * s, p.x + 8 * s, p.y)
          .quadraticCurveTo(p.x + 12 * s, p.y + 3 * s, p.x + 16 * s, p.y)
          .stroke({ width: Math.max(1, 0.8 * unit), color: colors.ripple, cap: 'round' });
      }
      layer.addChild(g);
    });
    this.gull
      .clear()
      .moveTo(-6 * unit, 0)
      .quadraticCurveTo(-3 * unit, -3.5 * unit, 0, 0)
      .quadraticCurveTo(3 * unit, -3.5 * unit, 6 * unit, 0)
      .stroke({ width: Math.max(1, 0.7 * unit), color: colors.gull, alpha: 0.8, cap: 'round' });
    this.apply(false);
  }

  /** Owners' flag cloths, each pivoting on its pole top. */
  setFlags(flags: ReadonlyMap<number, Container>): void {
    this.flags = flags;
  }

  /** The token whose turn it is; the one before stands at rest again. */
  setToken(token: Container | null): void {
    if (token === this.token) return;
    if (this.token !== null && !this.token.destroyed) this.token.scale.y = this.token.scale.x;
    this.token = token;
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
      r.x = 0;
      r.alpha = RIPPLE_ALPHA_MIN;
    });
    for (const f of this.flags.values()) {
      if (f.destroyed) continue;
      f.skew.x = 0;
      f.scale.x = 1;
    }
    if (this.token !== null && !this.token.destroyed) this.token.scale.y = this.token.scale.x;
    this.breathing = false;
  }

  private apply(still: boolean): void {
    this.ripples.forEach((r, k) => {
      const { dx, alpha } = rippleAt(this.t, k as 0 | 1);
      r.x = dx;
      r.alpha = alpha;
    });
    for (const [cell, f] of this.flags) {
      if (f.destroyed) continue;
      const { skew, scaleX } = flagSway(this.t, cell);
      f.skew.x = skew;
      f.scale.x = scaleX;
    }
    const token = this.token !== null && !this.token.destroyed ? this.token : null;
    if (still && token !== null && token.visible) {
      token.scale.y = token.scale.x * breath(this.t);
      this.breathing = true;
    } else if (this.breathing) {
      // Something else moves the board now (camera, the queue): the token stands at its own height once.
      if (token !== null) token.scale.y = token.scale.x;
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
    if (this.width === 0) return;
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
    const x = -20 + (this.width + 40) * (ltr ? k : 1 - k);
    const y = this.height * (0.08 + 0.04 * (this.gulls % 3)) + 6 * Math.sin(k * TAU);
    this.gull.position.set(x, y);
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
  private readonly onFrame: ((gap: number) => void) | undefined;

  /** `onFrame` gets the gap since the previous animation frame on each one, never across a pause (auto power). */
  constructor(tick: (dt: number) => void, onFrame?: (gap: number) => void) {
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
    if (this.prev !== 0) this.onFrame?.(now - this.prev);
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
