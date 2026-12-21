/**
 * One high leap of a token (island plan I-M7, island audit 3 H5): a card move or the way to «Затримка» is not a walk
 * along the board, so the token rises, flies straight over the island and falls onto its cell with the landing squash
 * of a hop. A drop from above onto a cell (the tokens' entrance at the start of a match) is the same leap from a point
 * over that cell. The tweens are on the token and its scale, so `stopMotionOf` (hop.ts) cuts a leap short like a hop.
 */
import { gsap } from 'gsap';
import { sleepMotion } from './clock.ts';
import type { Movable, Playing, Point } from './hop.ts';
import { LANDING_MS, LEAP_LIFT, LEAP_LIFT_PER_PX, LEAP_RISE } from './timing.ts';

/** A token: a position, a scale and an alpha (a PixiJS container fits as it is). */
export type Leaper = Movable & { alpha: number };

const DONE: Playing = { finish: () => undefined, active: false };

/** Stretch in the air and squash on landing, as a hop (prototype keyframes). */
const STRETCH = { x: 0.9, y: 1.14 } as const;
const LANDING = [
  { x: 1.2, y: 0.8 },
  { x: 0.96, y: 1.05 },
  { x: 1, y: 1 },
] as const;

/** Height of a leap between two points, in board px: higher the farther it goes. */
export function leapLift(a: Point, b: Point): number {
  return LEAP_LIFT + LEAP_LIFT_PER_PX * Math.hypot(b.x - a.x, b.y - a.y);
}

/** 0 → 1 → 0 over the leap: up until LEAP_RISE, then down, faster at the end (a fall). */
export function leapArc(f: number): number {
  const t = Math.min(1, Math.max(0, f));
  if (t <= LEAP_RISE) {
    const u = 1 - t / LEAP_RISE;
    return 1 - u * u;
  }
  const u = (t - LEAP_RISE) / (1 - LEAP_RISE);
  return 1 - u * u;
}

/**
 * Leaps `target` from `from` to `to` in `durationMs` with `lift` px of height at the top, then squashes it on landing
 * when `landing` is set. With `from` equal to `to` and a lift, the token rises and falls in place. With `delayMs` the
 * target waits hidden at `from` and appears when its leap starts (tokens dropping in turn). A zero duration puts it on
 * `to` at once.
 */
export function leapTo(
  target: Leaper,
  from: Point,
  to: Point,
  durationMs: number,
  lift: number,
  landing = true,
  delayMs = 0,
): Playing {
  gsap.killTweensOf(target);
  gsap.killTweensOf(target.scale);
  target.scale.x = 1;
  target.scale.y = 1;
  if (durationMs <= 0) {
    target.x = to.x;
    target.y = to.y;
    target.alpha = 1;
    return DONE;
  }
  const sec = durationMs / 1000;
  const wait = Math.max(0, delayMs) / 1000;
  const draw = (f: number): void => {
    const s = leapArc(f);
    target.y = from.y + (to.y - from.y) * f - lift * s;
    target.scale.x = 1 + (STRETCH.x - 1) * s;
    target.scale.y = 1 + (STRETCH.y - 1) * s;
  };
  target.x = from.x;
  draw(0);
  // Tweens on the target and its scale only (no timeline of its own), so `stopMotionOf` stops a leap like a hop.
  const tweens: gsap.core.Tween[] = [];
  if (wait > 0) {
    target.alpha = 0;
    tweens.push(gsap.set(target, { alpha: 1, delay: wait }));
  }
  // x goes straight; y and the stretch follow the flight's progress.
  const flight: gsap.core.Tween = gsap.to(target, {
    x: to.x,
    duration: sec,
    delay: wait,
    ease: 'none',
    onUpdate: () => draw(flight.progress()),
  });
  tweens.push(flight);
  if (landing) {
    const step = LANDING_MS / 1000 / LANDING.length;
    LANDING.forEach((k, i) =>
      tweens.push(
        gsap.to(target.scale, {
          ...k,
          duration: step,
          delay: wait + sec + i * step,
          ease: 'back.out(1.6)',
        }),
      ),
    );
  }
  // New tweens wake GSAP's own frame loop; the board ticker drives them instead (clock.ts).
  sleepMotion();
  return {
    finish: () => {
      for (const tw of tweens) {
        tw.progress(1);
        tw.kill();
      }
    },
    get active() {
      return tweens.some((tw) => tw.isActive() || tw.progress() < 1);
    },
  };
}
