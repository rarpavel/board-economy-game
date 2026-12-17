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

function roll(): DiceRoll {
  return {
    dice: [sprite(), sprite()],
    sum: sprite(),
    rest: [
      { x: 100, y: 300 },
      { x: 160, y: 300 },
    ],
    drop: 150,
  };
}

const run = (ms: number): void => {
  for (let t = 0; t < ms; t += 10) advanceMotion(10);
};

afterEach(() => finishMotion());

describe('dice in the screen layer (#88)', () => {
  it('land on their rest spots, then the sum appears', () => {
    const r = roll();
    rollDice(r, 900);
    run(450);
    expect(r.sum.visible).toBe(false);
    run(500);
    expect(r.dice.map((d) => [d.x, d.y, d.rotation])).toEqual([
      [100, 300, 0],
      [160, 300, 0],
    ]);
    expect(r.sum.visible).toBe(true);
  });

  it('the sum stays readable for 600 ms even when hidden at once', () => {
    const r = roll();
    rollDice(r, 0);
    expect(r.sum.visible).toBe(true);
    hideDice(r);
    run(SUM_HOLD_MS - 50);
    expect(r.sum.visible).toBe(true);
    run(100);
    expect(r.sum.visible).toBe(false);
    expect(r.dice.every((d) => !d.visible)).toBe(true);
  });

  it('a new roll cancels the old hold', () => {
    const r = roll();
    rollDice(r, 0);
    hideDice(r);
    run(300);
    rollDice(r, 0);
    run(400);
    expect(r.sum.visible).toBe(true);
  });
});

describe('skip and the sum hold', () => {
  it('ending every timeline (skip) does not cut the 600 ms hold', () => {
    const r = roll();
    rollDice(r, 900);
    run(950);
    finishMotion();
    hideDice(r);
    expect(r.sum.visible).toBe(true);
    run(SUM_HOLD_MS);
    expect(r.sum.visible).toBe(false);
  });
});
