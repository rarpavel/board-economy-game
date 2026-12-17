/**
 * One clock for the board and the HUD motion (ADR 0004, design audit D4 «Для рушія»). GSAP does not run its own
 * requestAnimationFrame clock: the PixiJS ticker (or a test) advances it frame by frame through `advanceMotion`, so the
 * board draws and the tweens step on the same tick, and nothing runs while the board is idle.
 *
 * Motion time only grows while something plays; a pause between turns does not count, so a timeline made after a
 * long idle starts at its beginning instead of jumping to its end.
 */
import { gsap } from 'gsap';
import { MAX_FRAME_MS } from './timing.ts';

gsap.ticker.remove(gsap.updateRoot);
gsap.ticker.lagSmoothing(0);
gsap.ticker.sleep();

let nowMs = 0;

/** Motion time in ms: the sum of the frames played so far. */
export function motionNow(): number {
  return nowMs;
}

/** Steps every running tween by one frame (capped, so a stalled tab does not skip whole timelines). */
export function advanceMotion(dtMs: number): void {
  nowMs += Math.min(Math.max(dtMs, 0), MAX_FRAME_MS);
  gsap.updateRoot(nowMs / 1000);
}

/** Something is still tweening. */
export function motionBusy(): boolean {
  return gsap.globalTimeline
    .getChildren(false, true, true)
    .some((c) => c.isActive() || c.progress() < 1);
}

/** Every running timeline jumps to its end state and is dropped (skip, a full state from the server). */
export function finishMotion(): void {
  for (const child of gsap.globalTimeline.getChildren(false, true, true)) {
    child.progress(1);
    child.kill();
  }
  gsap.ticker.sleep();
}

/** Marks a timeline whose targets outlive the board (the results count-up): `killMotion` finishes it instead. */
export const KEEP = 'rl-keep';

/**
 * Drops every timeline without touching its targets (they may be destroyed: the board is going away). Timelines marked
 * `KEEP` only update React state, so they jump to their end instead of freezing half way.
 */
export function killMotion(): void {
  for (const child of gsap.globalTimeline.getChildren(false, true, true)) {
    if (child.data === KEEP) child.progress(1);
    child.kill();
  }
  gsap.ticker.sleep();
}

/** Nothing to play: GSAP's own ticker, woken by any new tween, goes back to sleep (no idle frame loop). */
export function sleepMotion(): void {
  gsap.ticker.sleep();
}

/** Tweens alive in the global timeline; 0 when idle (#88 acceptance: no tween left running). */
export function liveTweens(): number {
  return gsap.globalTimeline.getChildren().length;
}
