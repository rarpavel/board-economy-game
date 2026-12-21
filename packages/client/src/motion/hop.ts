/**
 * Token hops along the board path (#88, prototype v3.1 `move`): one hop per cell, rising for 45% of the hop and
 * falling onto the next cell with a stretch, the last hop higher, then a landing squash. The tween works on any object
 * with a position and a scale, so the PixiJS token and a test double both fit.
 */
import { gsap } from 'gsap';
import { sleepMotion } from './clock.ts';
import {
  FAST_CELLS_PER_HOP,
  FAST_GROUP_FROM,
  type MotionMode,
  HOP_LIFT,
  HOP_LIFT_LAST,
  HOP_RISE,
  LANDING_MS,
} from './timing.ts';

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

/** The running hop of each target: it tweens its own progress, so killing the target's tweens alone would miss it. */
const hopsOf = new WeakMap<object, gsap.core.Timeline>();

function killHopOf(target: object): void {
  hopsOf.get(target)?.kill();
  hopsOf.delete(target);
}

/** Stops any motion of `target` where it is (the caller then puts it where it belongs). */
export function stopMotionOf(target: Movable): void {
  killHopOf(target);
  gsap.killTweensOf(target);
  gsap.killTweensOf(target.scale);
  target.scale.x = 1;
  target.scale.y = 1;
}

/** Stops any motion of `target` without touching it (it may be destroyed). */
export function dropMotionOf(target: object): void {
  killHopOf(target);
  gsap.killTweensOf(target);
}

/** Number of visible hops for a move of `cells` (motion-engine-requirements item 2: «Швидкі» group from 8 cells). */
export function visibleHops(cells: number, mode: MotionMode): number {
  if (mode !== 'fast' || cells < FAST_GROUP_FROM) return cells;
  return Math.ceil(cells / FAST_CELLS_PER_HOP);
}

/** Island plan I-M2: what moves with a hop besides the token. */
export interface HopExtra {
  /** Stays on the ground under the token (its shadow): it shrinks as the token rises. */
  readonly ground?: Movable;
  /** Lift factor (≥ 1): higher hops where the board is small on screen. */
  readonly liftGain?: number;
}

/** A token's shadow shrinks to this scale at the top of a hop. */
const GROUND_AT_TOP = 0.65;

function placeGround(ground: Movable, p: Point, s: number): void {
  ground.x = p.x;
  ground.y = p.y;
  const k = 1 - (1 - GROUND_AT_TOP) * s;
  ground.scale.x = k;
  ground.scale.y = k;
}

/** 0 → 1 → 0 over one hop: up fast until HOP_RISE, then down onto the cell. */
function arc(f: number): number {
  if (f <= HOP_RISE) {
    const u = 1 - f / HOP_RISE;
    return 1 - u * u;
  }
  const u = (f - HOP_RISE) / (1 - HOP_RISE);
  return 1 - u * u;
}

/**
 * Hops `target` through `points` (the start spot first, the landing spot last) in `durationMs` as `hops` visible hops
 * (one per cell by default; fewer groups cells, each hop then slides over its cells along the path, never the chord),
 * then squashes it on landing when `landing` is set. `onHop` runs at each hop's take-off (its sound). A zero duration or a path without legs puts it on the landing
 * spot at once.
 */
export function hopAlong(
  target: Movable,
  points: readonly Point[],
  durationMs: number,
  landing: boolean,
  hops: number = points.length - 1,
  onHop?: (index: number) => void,
  /** The token touches its arrival cell (island plan I-M8: the landing sound). */
  onLand?: () => void,
  extra: HopExtra = {},
): Playing {
  stopMotionOf(target);
  const end = points.at(-1);
  if (end === undefined) return DONE;
  const legs = points.length - 1;
  const ground = extra.ground;
  const gain = extra.liftGain ?? 1;
  if (legs < 1 || durationMs <= 0) {
    target.x = end.x;
    target.y = end.y;
    if (ground !== undefined) placeGround(ground, end, 0);
    return DONE;
  }
  const count = Math.max(1, Math.min(legs, Math.round(hops)));
  // Every hop lands on a cell: `legs` split into `count` whole runs, the longer ones first (8 → 3 + 3 + 2).
  const ends: number[] = [0];
  for (let h = 0; h < count; h++) {
    const base = Math.floor(legs / count);
    ends.push((ends[h] as number) + base + (h < legs % count ? 1 : 0));
  }
  const at = (h: number, f: number): Point => {
    const from = ends[h] as number;
    const k = Math.min(legs, Math.max(0, from + ((ends[h + 1] as number) - from) * f));
    const i = Math.min(legs - 1, Math.floor(k));
    const a = points[i] as Point;
    const b = points[i + 1] as Point;
    const r = k - i;
    return { x: a.x + (b.x - a.x) * r, y: a.y + (b.y - a.y) * r };
  };
  const progress = { u: 0 };
  const draw = (): void => {
    const h = Math.min(count - 1, Math.floor(progress.u * count));
    const f = progress.u >= 1 ? 1 : progress.u * count - h;
    const s = arc(f);
    const lift = (h === count - 1 ? HOP_LIFT_LAST : HOP_LIFT) * gain * s;
    const p = at(h, f);
    target.x = p.x;
    target.y = p.y - lift;
    if (ground !== undefined) placeGround(ground, p, s);
    target.scale.x = 1 + (STRETCH.x - 1) * s;
    target.scale.y = 1 + (STRETCH.y - 1) * s;
  };
  draw();
  const sec = durationMs / 1000;
  const tl = gsap.timeline();
  tl.to(progress, { u: 1, duration: sec, ease: 'none', onUpdate: draw }, 0);
  // Sound marks (#91 decision 2): one per visible hop, at its take-off, on the same timeline as the motion.
  if (onHop !== undefined) {
    for (let h = 0; h < count; h++) tl.call(onHop, [h], (sec * h) / count);
  }
  if (onLand !== undefined) tl.call(onLand, [], sec);
  if (landing) {
    const step = LANDING_MS / 1000 / LANDING.length;
    LANDING.forEach((k, i) =>
      tl.to(target.scale, { ...k, duration: step, ease: 'back.out(1.6)' }, sec + i * step),
    );
  }
  hopsOf.set(target, tl);
  // A new timeline wakes GSAP's own frame loop; the board ticker drives it instead (clock.ts).
  sleepMotion();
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

/**
 * «Менше руху» (motion-engine-requirements item 3): the token is already on its arrival spot, where the camera is, and
 * fades in over `durationMs` instead of hopping. A zero duration shows it at once.
 */
export function fadeIn(target: { alpha: number }, durationMs: number): Playing {
  gsap.killTweensOf(target, 'alpha');
  if (durationMs <= 0) {
    target.alpha = 1;
    return DONE;
  }
  target.alpha = 0;
  const tw = gsap.to(target, { alpha: 1, duration: durationMs / 1000, ease: 'none' });
  sleepMotion();
  return {
    finish: () => {
      tw.progress(1);
      tw.kill();
    },
    get active() {
      return tw.isActive() || tw.progress() < 1;
    },
  };
}
