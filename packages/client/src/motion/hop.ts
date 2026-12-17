/**
 * Token hops along the board path (#88, prototype v3.1 `move`): one hop per cell, rising for 45% of the hop and
 * falling onto the next cell with a stretch, the last hop higher, then a landing squash. The tween works on any object
 * with a position and a scale, so the PixiJS token and a test double both fit.
 */
import { gsap } from 'gsap';
import { sleepMotion } from './clock.ts';
import { HOP_LIFT, HOP_LIFT_LAST, HOP_RISE, LANDING_MS } from './timing.ts';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** What a hop moves: a PixiJS container fits as it is. */
export interface Movable {
  x: number;
  y: number;
  readonly scale: { x: number; y: number };
}

/** A running piece of motion, without GSAP types leaking out of `motion/`. */
export interface Playing {
  /** Jumps to the end state and stops. */
  finish(): void;
  readonly active: boolean;
}

const DONE: Playing = { finish: () => undefined, active: false };

/** Stretch while in the air and squash on landing (prototype keyframes). */
const STRETCH = { x: 0.92, y: 1.1 } as const;
const LANDING = [
  { x: 1.18, y: 0.82 },
  { x: 0.96, y: 1.05 },
  { x: 1, y: 1 },
] as const;

/** Stops any motion of `target` where it is (the caller then puts it where it belongs). */
export function stopMotionOf(target: Movable): void {
  gsap.killTweensOf(target);
  gsap.killTweensOf(target.scale);
  target.scale.x = 1;
  target.scale.y = 1;
}

/** Stops any motion of `target` without touching it (it may be destroyed). */
export function dropMotionOf(target: object): void {
  gsap.killTweensOf(target);
}

/**
 * Hops `target` through `points` (the start spot first, the landing spot last) in `durationMs`, then squashes it on
 * landing when `landing` is set. A zero duration or a path without legs puts it on the landing spot at once.
 */
export function hopAlong(
  target: Movable,
  points: readonly Point[],
  durationMs: number,
  landing: boolean,
): Playing {
  stopMotionOf(target);
  const end = points.at(-1);
  if (end === undefined) return DONE;
  const legs = points.length - 1;
  if (legs < 1 || durationMs <= 0) {
    target.x = end.x;
    target.y = end.y;
    return DONE;
  }
  const first = points[0] as Point;
  target.x = first.x;
  target.y = first.y;
  const leg = durationMs / 1000 / legs;
  const rise = leg * HOP_RISE;
  const fall = leg - rise;
  const tl = gsap.timeline();
  for (let s = 0; s < legs; s++) {
    const a = points[s] as Point;
    const b = points[s + 1] as Point;
    const at = s * leg;
    const lift = s === legs - 1 ? HOP_LIFT_LAST : HOP_LIFT;
    tl.to(target, { x: b.x, duration: leg, ease: 'none' }, at)
      .to(target, { y: Math.min(a.y, b.y) - lift, duration: rise, ease: 'power2.out' }, at)
      .to(target, { y: b.y, duration: fall, ease: 'power2.in' }, at + rise)
      .to(target.scale, { ...STRETCH, duration: rise, ease: 'power2.out' }, at)
      .to(target.scale, { x: 1, y: 1, duration: fall, ease: 'power2.in' }, at + rise);
  }
  // A new timeline wakes GSAP's own frame loop; the board ticker drives it instead (clock.ts).
  sleepMotion();
  if (landing) {
    const step = LANDING_MS / 1000 / LANDING.length;
    LANDING.forEach((k, i) =>
      tl.to(target.scale, { ...k, duration: step, ease: 'back.out(1.6)' }, legs * leg + i * step),
    );
  }
  return {
    finish: () => {
      tl.progress(1);
      tl.kill();
    },
    get active() {
      return tl.isActive() || tl.progress() < 1;
    },
  };
}
