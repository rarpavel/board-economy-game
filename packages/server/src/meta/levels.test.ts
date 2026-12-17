/** #111 decision 6: levels of meta-game §2.3 up to 20, then 750 XP per level (D206), stars after 30. */
import { describe, expect, it } from 'vitest';
import { levelCost, levelOf, MAX_LEVEL_XP, xpForLevel } from './levels.ts';

// meta-game §2.3, levels 1–20.
const TABLE = [
  0, 150, 340, 570, 840, 1150, 1500, 1890, 2320, 2790, 3300, 3850, 4440, 5070, 5740, 6450, 7200,
  7990, 8820, 9690,
];

describe('levels (#111)', () => {
  it('cumulative XP for levels 1–20 equals meta-game §2.3', () => {
    expect(TABLE.map((_, i) => xpForLevel(i + 1))).toEqual(TABLE);
  });
  it('levels 21–30 cost 750 each; level 30 at 17 190', () => {
    for (let l = 20; l < 30; l++) expect(levelCost(l)).toBe(750);
    expect(MAX_LEVEL_XP).toBe(17_190);
    expect(() => levelCost(30)).toThrow();
  });
  it('levelOf at the boundaries and stars after 30', () => {
    expect(levelOf(0)).toEqual({ level: 1, stars: 0 });
    expect(levelOf(149)).toEqual({ level: 1, stars: 0 });
    expect(levelOf(150)).toEqual({ level: 2, stars: 0 });
    expect(levelOf(9690)).toEqual({ level: 20, stars: 0 });
    expect(levelOf(10_439)).toEqual({ level: 20, stars: 0 });
    expect(levelOf(10_440)).toEqual({ level: 21, stars: 0 });
    expect(levelOf(17_190)).toEqual({ level: 30, stars: 0 });
    expect(levelOf(17_190 + 1_499)).toEqual({ level: 30, stars: 1 });
    expect(levelOf(17_190 + 1_500)).toEqual({ level: 30, stars: 2 });
  });
});
