import { afterEach, describe, expect, it } from 'vitest';
import { advanceMotion, finishMotion } from './clock.ts';
import { hideDice, rollDice, type DiceRoll, type ScreenSprite } from './dice.ts';
import { SUM_HOLD_MS } from './timing.ts';

const sprite = (): ScreenSprite => ({
  x: 0,
  y: 0,
  rotation: 0,
  alpha: 1,
  visible: false,
  scale: { x: 1, y: 1 },
});
const roll = (): DiceRoll => ({
  dice: [sprite(), sprite()],
  sum: sprite(),
  rest: [
    { x: 0, y: 0 },
    { x: 60, y: 0 },
  ],
  drop: 60,
});
const run = (ms: number): void => {
  for (let t = 0; t < ms; t += 10) advanceMotion(10);
};

afterEach(() => finishMotion());

describe('dice hide after the landing (island plan I-M4)', () => {
  it('wait for the token to land, beyond the sum hold', () => {
    const r = roll();
    rollDice(r, 0);
    hideDice(r, SUM_HOLD_MS + 500);
    run(SUM_HOLD_MS + 400);
    expect(r.sum.visible).toBe(true);
    run(200);
    expect(r.sum.visible).toBe(false);
  });

  it('a skip during the hop does not cut the 600 ms sum hold', () => {
    const r = roll();
    rollDice(r, 900);
    run(910);
    hideDice(r, 700);
    run(50);
    finishMotion();
    hideDice(r);
    expect(r.sum.visible).toBe(true);
    run(SUM_HOLD_MS);
    expect(r.sum.visible).toBe(false);
  });
});
