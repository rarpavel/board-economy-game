/**
 * Room randomness (spec v9 §16, D12, D85, D108; AGENTS.md): every random result of a match comes from
 * crypto.randomInt here and reaches the engine inside a journaled action. Math.random is forbidden by lint.
 */
import { randomInt } from 'node:crypto';
import type { Rng } from '@rollisle/bots';

export * from '@rollisle/table/random';

/** Uniform integer in [0, n) from the OS CSPRNG. */
export const cryptoRng: Rng = {
  int(n: number): number {
    if (!Number.isInteger(n) || n < 1) throw new RangeError(`int(${n})`);
    return randomInt(n);
  },
};
