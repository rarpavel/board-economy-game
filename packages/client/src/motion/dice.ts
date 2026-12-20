/**
 * Dice in the screen layer (#88 decision 3, D4 «Для рушія», motion prototype `dice`): two dice tumble in from below,
 * settle with a small bounce, then the sum appears. The sum stays at least 600 ms and a new roll cancels the old hold
 * (motion-engine-requirements items 4–5). Drawing is the board's: this only moves what it is given.
 */
import { gsap } from 'gsap';
import { motionNow, sleepMotion } from './clock.ts';
import { DICE_POP_MS, DICE_POP_SCALE, DIE_STAGGER_MS, SUM_HOLD_MS, TIMING } from './timing.ts';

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

/** Per roll display: motion time until which the sum must stay, and the pending hide. */
interface Hold {
  until: number;
  hide: gsap.core.Tween | null;
}
const holds = new WeakMap<DiceRoll, Hold>();
function holdOf(roll: DiceRoll): Hold {
  let h = holds.get(roll);
  if (h === undefined) {
    h = { until: 0, hide: null };
    holds.set(roll, h);
  }
  return h;
}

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
  const h = holdOf(roll);
  h.hide?.kill();
  h.hide = null;
  h.until = 0;
  for (const s of [...roll.dice, roll.sum]) {
    gsap.killTweensOf(s);
    gsap.killTweensOf(s.scale);
    s.scale.x = 1;
    s.scale.y = 1;
    s.visible = false;
  }
}

/**
 * Plays a roll in `durationMs` (the queue's slot). The sum appears when the dice land and hides `SUM_HOLD_MS` later at
 * the earliest; with no time (skip, «Без анімацій») everything shows at once and the sum still holds. `calm` («Менше
 * руху») fades instead of moving. `onTumble` gets the time into the roll on each of its frames (the board changes the
 * faces with it), and the full duration once the dice land; with no time it is not called.
 */
export function rollDice(
  roll: DiceRoll,
  durationMs: number,
  calm = false,
  onTumble?: (elapsedMs: number) => void,
): void {
  clearDice(roll);
  const [a, b] = roll.dice;
  const sec = durationMs / 1000;
  const tl = gsap.timeline();
  if (sec > 0 && calm) {
    // «Менше руху» (#89): no tumble, the dice fade in on their spots.
    [a, b].forEach((die, k) => {
      settle(die, roll.rest[k] as { x: number; y: number });
      die.alpha = 0;
      tl.to(die, { alpha: 1, duration: sec }, 0);
    });
  } else if (sec > 0) {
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
        .to(die, { rotation: 0, duration: land, ease: 'power3.out' }, 0)
        // Island plan I-M4: a pop once it has landed.
        .to(
          die.scale,
          {
            x: DICE_POP_SCALE,
            y: DICE_POP_SCALE,
            duration: DICE_POP_MS / 2000,
            yoyo: true,
            repeat: 1,
            ease: 'power2.out',
          },
          land,
        );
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
  if (sec > 0 && onTumble !== undefined) {
    tl.eventCallback('onUpdate', () => onTumble(Math.min(durationMs, tl.time() * 1000)));
    tl.call(() => onTumble(durationMs), [], sec);
  }
  holdOf(roll).until = motionNow() + durationMs + SUM_HOLD_MS;
  sleepMotion();
}

/**
 * Hides the dice and the sum, but not before the sum has been readable for `SUM_HOLD_MS`, and not before `afterMs`
 * from now (island plan I-M4: once the token has landed).
 */
export function hideDice(roll: DiceRoll, afterMs = 0): void {
  const h = holdOf(roll);
  // Measured on the motion clock, so a skip (which ends every timeline) cannot cut the hold short.
  const left = Math.max(h.until - motionNow(), afterMs);
  if (left <= 0) {
    clearDice(roll);
    return;
  }
  h.hide?.kill();
  h.hide = gsap.delayedCall(left / 1000, () => {
    h.hide = null;
    // A skip finishes this call early: the sum still keeps what is left of its hold.
    if (h.until > motionNow()) hideDice(roll);
    else clearDice(roll);
  });
  sleepMotion();
}
