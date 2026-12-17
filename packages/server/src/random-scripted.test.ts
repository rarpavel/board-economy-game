import { describe, expect, it } from 'vitest';
import { cryptoRng, rollDie, scriptedRng, shuffle } from './random.ts';

describe('scripted randomness of the e2e server', () => {
  it('rolls 1 + 2 = 3 on every pair, whatever came before, and never a double', () => {
    const rng = scriptedRng();
    for (let i = 0; i < 10; i++) {
      // Other draws in between (a spare die, a shuffle) must not shift the pairs.
      shuffle(rng, [1, 2, 3, 4, 5, 6]);
      const a = rollDie(rng);
      const b = rollDie(rng);
      expect(a + b).toBe(3);
      // Each action also draws 3 spare dice (D108): an odd count.
      rollDie(rng);
      rollDie(rng);
      rollDie(rng);
    }
  });

  it('shuffles keep their order and every draw takes the last option', () => {
    const rng = scriptedRng();
    expect(shuffle(rng, [0, 1, 2, 3])).toEqual([0, 1, 2, 3]);
    expect(rng.int(5)).toBe(4);
  });

  it('production randomness has no scripted dice', () => {
    expect('die' in cryptoRng).toBe(false);
  });
});
