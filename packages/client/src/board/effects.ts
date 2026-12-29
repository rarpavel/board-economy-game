/**
 * Effects on the island (island fix plan I-M1, decision O9): coins flying along an arc between tokens and the bank,
 * tiles flashing in an owner's colour, dust at a building's foot, a ring where coins land, a token melting when its
 * player leaves. Every short-lived object comes from the one particle pool (`particles.ts`, 40 at most, 16 in
 * economy): over the cap an effect gets thinner, the frame stays on time. Effects hold no game state and never decide
 * anything: money and owners on screen come from the server state. They step on BoardView's frames and report `busy`,
 * so the motion queue keeps the ticker running until they are done (ADR 0004).
 */
import { Container, Graphics } from 'pixi.js';
import { colorNumber } from '../design/tokens.ts';
import {
  COIN_FLIGHT_MIN_MS,
  COIN_FLIGHT_MS,
  COIN_LAND_MS,
  COIN_STAGGER_MS,
  COINS_FAST,
  COINS_FEW,
  COINS_FEW_UNTIL,
  COINS_MANY,
  COINS_MANY_FROM,
  COINS_SMALL,
  COINS_SMALL_UNTIL,
  COINS_TINY,
  COINS_TINY_UNTIL,
  DUST_MS,
} from '../motion/timing.ts';
import { ParticlePool } from './particles.ts';
import type { Point } from './path.ts';

/** Coin radius and the dust's, in board px. */
export const COIN_R = 5.5;
const DUST_R = 2.2;
/** How far dust drifts, in board px. */
const DUST_SPREAD = 14;
/** Ring radius where coins land, growing to RING_R × 1.6 (not in «Менше руху»). */
const RING_R = 9;
/** Coin flips while it flies. */
const COIN_TURNS = 1.5;

/**
 * Coins for a payment of `amount` (island audit 3 C2): 2 up to 10 and 3 up to 20 (re-audit r2 L3), 4 up to 100, 6 from
 * 200, in between by the amount (re-audit r2 M2); «Швидкі» at most 3.
 */
export function coinCount(amount: number, fast: boolean): number {
  const n = ((): number => {
    if (amount <= COINS_TINY_UNTIL) return COINS_TINY;
    if (amount <= COINS_SMALL_UNTIL) return COINS_SMALL;
    if (amount <= COINS_FEW_UNTIL) return COINS_FEW;
    if (amount >= COINS_MANY_FROM) return COINS_MANY;
    const t = (amount - COINS_FEW_UNTIL) / (COINS_MANY_FROM - COINS_FEW_UNTIL);
    return Math.round(COINS_FEW + (COINS_MANY - COINS_FEW) * t);
  })();
  return fast ? Math.min(COINS_FAST, n) : n;
}

/**
 * Flight time of each of `n` coins sent COIN_STAGGER_MS apart, so the last one lands within `budgetMs`: at most
 * COIN_FLIGHT_MS, never under COIN_FLIGHT_MIN_MS (then the last coin may land a little after the slot).
 */
export function coinFlightMs(n: number, budgetMs: number): number {
  const room = budgetMs - COIN_STAGGER_MS * Math.max(0, n - 1);
  return Math.max(COIN_FLIGHT_MIN_MS, Math.min(COIN_FLIGHT_MS, room));
}

/** A point at `t` ∈ [0, 1] of a quadratic arc from `a` to `b`, its top `lift` board px above the chord's middle. */
export function arcPoint(a: Point, b: Point, lift: number, t: number): Point {
  const k = Math.min(1, Math.max(0, t));
  const cx = (a.x + b.x) / 2;
  const cy = (a.y + b.y) / 2 - 2 * lift;
  const u = 1 - k;
  return {
    x: u * u * a.x + 2 * u * k * cx + k * k * b.x,
    y: u * u * a.y + 2 * u * k * cy + k * k * b.y,
  };
}

/** Height of a coin's arc: higher for longer flights, like a throw. */
export function arcLift(a: Point, b: Point): number {
  return 18 + 0.25 * Math.hypot(b.x - a.x, b.y - a.y);
}

/** GSAP's `back.out(s)`: overshoots past 1 and settles on it. */
export function backOut(t: number, s: number): number {
  const k = Math.min(1, Math.max(0, t)) - 1;
  return k * k * ((s + 1) * k + s) + 1;
}

type Fx =
  | {
      readonly kind: 'coin';
      readonly g: Graphics;
      readonly from: Point;
      readonly to: Point;
      readonly lift: number;
      readonly delay: number;
      /** Re-audit r2 M2: the coin's scale, so it keeps its size on screen. */
      readonly size: number;
      readonly ms: number;
      elapsed: number;
      /** The last coin of a payment: where it lands a ring shows, and the payment's landing runs. */
      readonly landed: (() => void) | null;
    }
  | {
      readonly kind: 'dust';
      readonly g: Graphics;
      readonly from: Point;
      readonly dx: number;
      readonly dy: number;
      readonly delay: number;
      readonly ms: number;
      elapsed: number;
    }
  | {
      /** A tile or a ring that fades out; it grows only when `grow` is set. */
      readonly kind: 'glow';
      readonly g: Graphics;
      readonly delay: number;
      readonly ms: number;
      readonly peak: number;
      readonly grow: boolean;
      elapsed: number;
    }
  | {
      readonly kind: 'melt';
      readonly target: Container;
      readonly squash: boolean;
      readonly ms: number;
      elapsed: number;
    };

export class BoardEffects {
  /** In the world layer, over tokens and buildings, under the cell names. */
  readonly layer = new Container();
  private readonly pool: ParticlePool<Graphics>;
  private readonly live: Fx[] = [];

  constructor(lowPower = false) {
    this.layer.label = 'effects';
    this.pool = new ParticlePool<Graphics>(
      () => {
        const g = new Graphics();
        g.visible = false;
        // Always batched: a tile outline with round joins passes Pixi's 400-vertex «auto» limit, and every
        // unbatched effect would be a draw call of its own (island plan I-M6, diorama bench).
        g.context.batchMode = 'batch';
        this.layer.addChild(g);
        return g;
      },
      (g) => {
        g.visible = false;
        g.clear();
      },
      lowPower,
    );
  }

  get busy(): boolean {
    return this.live.length > 0;
  }

  /** Live pooled objects (tests, bench). */
  get particles(): number {
    return this.pool.active;
  }

  setLowPower(lowPower: boolean): void {
    this.pool.setLowPower(lowPower);
  }

  /**
   * `n` coins from `from` to `to` within `budgetMs`; `landed` runs once, when the last coin arrives (or at once when
   * no coin could be shown). Coins the pool cannot give are skipped; the landing still comes.
   */
  coins(
    from: Point,
    to: Point,
    n: number,
    budgetMs: number,
    landed?: () => void,
    size = 1,
    delayMs = 0,
  ): void {
    const ms = coinFlightMs(n, budgetMs);
    const lift = arcLift(from, to);
    const coins: Graphics[] = [];
    for (let i = 0; i < n; i++) {
      const g = this.pool.acquire();
      if (g === null) break;
      drawCoin(g);
      g.position.set(from.x, from.y);
      coins.push(g);
    }
    if (coins.length === 0) {
      landed?.();
      return;
    }
    coins.forEach((g, i) => {
      const last = i === coins.length - 1;
      this.live.push({
        kind: 'coin',
        g,
        from,
        to,
        lift,
        delay: delayMs + i * COIN_STAGGER_MS,
        size,
        ms,
        elapsed: 0,
        landed: last ? (landed ?? noop) : null,
      });
    });
  }

  /** `n` dust puffs drifting up and out of `at`, in `color`. */
  dust(at: Point, n: number, color: number, delayMs = 0): void {
    for (let i = 0; i < n; i++) {
      const g = this.pool.acquire();
      if (g === null) return;
      g.circle(0, 0, DUST_R).fill({ color });
      g.position.set(at.x, at.y);
      g.alpha = 0;
      g.visible = true;
      // Spread evenly around, with no randomness (Math.random is forbidden, and the same event looks the same).
      const a = Math.PI * (1 + i / Math.max(1, n - 1));
      this.live.push({
        kind: 'dust',
        g,
        from: at,
        dx: Math.cos(a) * DUST_SPREAD,
        dy: Math.sin(a) * DUST_SPREAD * 0.5 - 4,
        delay: delayMs,
        ms: DUST_MS,
        elapsed: 0,
      });
    }
  }

  /** A tile (`quad`) lit in `color` that fades out over `ms`, from `delayMs`. */
  flash(quad: readonly Point[], color: number, delayMs: number, ms: number): void {
    if (quad.length < 3) return;
    const g = this.pool.acquire();
    if (g === null) return;
    g.poly(
      quad.flatMap((p) => [p.x, p.y]),
      true,
    )
      .fill({ color })
      .stroke({ width: 2, color: colorNumber('focus-inner') });
    g.alpha = 0;
    g.visible = true;
    this.live.push({ kind: 'glow', g, delay: delayMs, ms, peak: 0.6, grow: false, elapsed: 0 });
  }

  /** A tile's outline (no fill) in `color` over a light edge, fading in and out: where a token arrived (I-M6). */
  outline(quad: readonly Point[], color: number, delayMs: number, ms: number): void {
    if (quad.length < 3) return;
    const g = this.pool.acquire();
    if (g === null) return;
    const points = quad.flatMap((p) => [p.x, p.y]);
    g.poly(points, true)
      .stroke({ width: 5, color: colorNumber('focus-inner'), join: 'round' })
      .poly(points, true)
      .stroke({ width: 3, color, join: 'round' });
    g.alpha = 0;
    g.visible = true;
    this.live.push({ kind: 'glow', g, delay: delayMs, ms, peak: 1, grow: false, elapsed: 0 });
  }

  /** A ring at `at` that fades out, growing unless `grow` is false («Менше руху»). */
  ring(
    at: Point,
    color: number,
    delayMs: number,
    grow: boolean,
    ms = COIN_LAND_MS,
    radius = RING_R,
  ): void {
    const g = this.pool.acquire();
    if (g === null) return;
    g.circle(0, 0, radius)
      .stroke({ width: 4, color: colorNumber('focus-inner') })
      .circle(0, 0, radius)
      .stroke({ width: 2, color });
    g.position.set(at.x, at.y);
    g.scale.set(1);
    g.alpha = 0;
    g.visible = true;
    this.live.push({ kind: 'glow', g, delay: delayMs, ms, peak: 1, grow, elapsed: 0 });
  }

  /**
   * A leaving player's token squashes (unless `squash` is false: «Менше руху») and melts over `ms`, then hides; its
   * scale and alpha come back for reuse.
   */
  melt(target: Container, ms: number, squash = true): void {
    if (ms <= 0) {
      endMelt(target);
      return;
    }
    this.live.push({ kind: 'melt', target, squash, ms, elapsed: 0 });
  }

  step(dt: number): void {
    const landings: (() => void)[] = [];
    for (let i = this.live.length - 1; i >= 0; i--) {
      const fx = this.live[i] as Fx;
      fx.elapsed += dt;
      if (this.show(fx)) continue;
      this.live.splice(i, 1);
      this.end(fx);
      if (fx.kind === 'coin' && fx.landed !== null) {
        // Pushed after index i: not stepped again in this frame.
        this.ring(fx.to, colorNumber('honey'), 0, true);
        landings.push(fx.landed);
      }
    }
    // After the loop: a landing may clear the effects.
    for (const landed of landings) landed();
  }

  /**
   * Skip or a jump to the final state: every effect ends now and landings still run once. `land` false (a full
   * state from the server replaced what was playing) drops them: the new state already holds the money.
   */
  clear(land = true): void {
    const all = this.live.splice(0);
    for (const fx of all) {
      this.end(fx);
      if (land && fx.kind === 'coin') fx.landed?.();
    }
  }

  /** Draws `fx` at its time; false once it is over. */
  private show(fx: Fx): boolean {
    if (fx.kind === 'melt') {
      const k = Math.min(1, fx.elapsed / fx.ms);
      if (fx.squash) fx.target.scale.set(1 + 0.25 * k, 1 - 0.8 * k);
      fx.target.alpha = 1 - k;
      return k < 1;
    }
    const t = (fx.elapsed - fx.delay) / fx.ms;
    if (t < 0) return true;
    const k = Math.min(1, t);
    if (fx.kind === 'coin') {
      fx.g.visible = true;
      // power2.in on the approach: the coin speeds up towards where it lands.
      const p = arcPoint(fx.from, fx.to, fx.lift, k * k);
      fx.g.position.set(p.x, p.y);
      fx.g.scale.set(
        fx.size * (0.35 + 0.65 * Math.abs(Math.cos(k * Math.PI * COIN_TURNS))),
        fx.size,
      );
    } else if (fx.kind === 'dust') {
      const e = 1 - (1 - k) * (1 - k);
      fx.g.position.set(fx.from.x + fx.dx * e, fx.from.y + fx.dy * e);
      fx.g.alpha = 0.9 * (1 - k);
    } else {
      // Up in the first fifth, then fading out.
      fx.g.alpha = fx.peak * (k < 0.2 ? k / 0.2 : (1 - k) / 0.8);
      if (fx.grow) fx.g.scale.set(1 + 0.6 * k);
    }
    return t < 1;
  }

  private end(fx: Fx): void {
    if (fx.kind === 'melt') {
      endMelt(fx.target);
      return;
    }
    // A tile's flash and outline are drawn in the board's own coordinates, so the next user starts from the origin.
    fx.g.position.set(0);
    fx.g.scale.set(1);
    fx.g.alpha = 1;
    this.pool.release(fx.g);
  }
}

const noop = (): void => undefined;

function endMelt(target: Container): void {
  target.visible = false;
  target.scale.set(1);
  target.alpha = 1;
}

/** A honey coin with a darker rim and a light edge, drawn into a pooled object. */
function drawCoin(g: Graphics): void {
  g.circle(0, 0, COIN_R)
    .fill({ color: colorNumber('honey') })
    .stroke({ width: 1.2, color: colorNumber('honey-lip') })
    .circle(-1, -1, COIN_R * 0.45)
    .fill({ color: colorNumber('honey-hi') });
  g.alpha = 1;
  g.visible = false;
}
