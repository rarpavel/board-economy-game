/**
 * Randomness of a match on the device (spec §25 З980, D1242): the browser's CSPRNG. Only for matches the server never
 * counts; its own rooms draw from `crypto.randomInt` (packages/server/src/random.ts).
 */
import type { Rng } from '@rollisle/bots';

const RANGE = 2 ** 32;

/** Uniform integer in [0, n): a value past the last whole multiple of n is drawn again, so none is likelier. */
export const deviceRng: Rng = {
  int(n: number): number {
    if (!Number.isInteger(n) || n < 1 || n > RANGE) throw new RangeError(`int(${n})`);
    const limit = RANGE - (RANGE % n);
    const word = new Uint32Array(1);
    for (;;) {
      crypto.getRandomValues(word);
      const x = word[0] as number;
      if (x < limit) return x % n;
    }
  },
};
