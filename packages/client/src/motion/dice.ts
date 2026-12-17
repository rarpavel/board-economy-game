/**
 * Dice in the screen layer (#88 decision 3, D4 «Для рушія», motion prototype `dice`): two dice tumble in from below,
 * settle with a small bounce, then the sum appears. The sum stays at least 600 ms and a new roll cancels the old hold
 * (motion-engine-requirements items 4–5). Drawing is the board's: this only moves what it is given.
 */
import { gsap } from 'gsap';
import { motionNow, sleepMotion } from './clock.ts';
import { DIE_STAGGER_MS, SUM_HOLD_MS, TIMING } from './timing.ts';

/** A die or the sum label: a PixiJS container fits as it is. */
export interface ScreenSprite {
  x: number;
  y: number;
  rotation: number;
  alpha: number;
  visible: boolean;
  readonly scale: { x: number; y: number };
}

export interface DiceRoll {
  readonly dice: readonly [ScreenSprite, ScreenSprite];
  readonly sum: ScreenSprite;
  /** Where each die rests. */
  readonly rest: readonly [{ x: number; y: number }, { x: number; y: number }];
  /** How far below its rest a die starts. */
  readonly drop: number;
}

let hold: gsap.core.Tween | null = null;
/** Motion time until which the sum must stay. */
let holdUntil = 0;

function settle(s: ScreenSprite, at: { x: number; y: number }): void {
  gsap.killTweensOf(s);
  gsap.killTweensOf(s.scale);
  s.x = at.x;
  s.y = at.y;
  s.rotation = 0;
  s.alpha = 1;
  s.scale.x = 1;
  s.scale.y = 1;
  s.visible = true;
}

/** Hides the dice and the sum now (a full state, or the next turn starts). */
export function clearDice(roll: DiceRoll): void {
  hold?.kill();
  hold = null;
  for (const s of [...roll.dice, roll.sum]) {
    gsap.killTweensOf(s);
    s.visible = false;
  }
}

/**
 * Plays a roll in `durationMs` (the queue's slot). The sum appears when the dice land and hides `SUM_HOLD_MS` later at
 * the earliest; with no time (skip, «Без анімацій») everything shows at once and the sum still holds.
 */
export function rollDice(roll: DiceRoll, durationMs: number): void {
  clearDice(roll);
  const [a, b] = roll.dice;
  const sec = durationMs / 1000;
  const tl = gsap.timeline();
  if (sec > 0) {
    const stagger = Math.min(DIE_STAGGER_MS / 1000, sec / 4);
    [a, b].forEach((die, k) => {
      const at = roll.rest[k] as { x: number; y: number };
      die.visible = true;
      die.alpha = 1;
      die.x = at.x - roll.drop / 2;
      die.y = at.y + roll.drop;
      die.rotation = -Math.PI * (k === 0 ? 3 : 4);
      const land = sec - stagger * (1 - k);
      tl.to(die, { x: at.x, duration: land, ease: 'power2.out' }, 0)
        .to(die, { y: at.y, duration: land, ease: 'bounce.out' }, 0)
        .to(die, { rotation: 0, duration: land, ease: 'power3.out' }, 0);
    });
  } else {
    settle(a, roll.rest[0]);
    settle(b, roll.rest[1]);
  }
  const fade = TIMING.normal.card / 2000;
  if (sec > 0) {
    roll.sum.visible = false;
    tl.call(
      () => {
        roll.sum.visible = true;
        roll.sum.alpha = 0;
      },
      [],
      sec,
    ).to(roll.sum, { alpha: 1, duration: fade }, sec);
  } else {
    roll.sum.visible = true;
    roll.sum.alpha = 1;
  }
  holdUntil = motionNow() + durationMs + SUM_HOLD_MS;
  hold = gsap.delayedCall(sec + SUM_HOLD_MS / 1000, () => {
    hold = null;
  });
  sleepMotion();
}

/** Hides the dice and the sum, but not before the sum has been readable for `SUM_HOLD_MS`. */
export function hideDice(roll: DiceRoll): void {
  if (hold === null) {
    clearDice(roll);
    return;
  }
  const left = Math.max(0, holdUntil - motionNow()) / 1000;
  hold.kill();
  hold = gsap.delayedCall(left, () => {
    hold = null;
    clearDice(roll);
  });
  sleepMotion();
}
