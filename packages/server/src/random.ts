/**
 * Room randomness (spec v9 §16, D12, D85, D108; AGENTS.md): every random result of a match comes from
 * crypto.randomInt here and reaches the engine inside a journaled action. Math.random is forbidden by lint.
 */
import { randomInt } from 'node:crypto';
import type { Die } from '@rollisle/engine';
import type { Rng } from '@rollisle/bots';

/** Uniform integer in [0, n) from the OS CSPRNG. */
export const cryptoRng: Rng = {
  int(n: number): number {
    if (!Number.isInteger(n) || n < 1) throw new RangeError(`int(${n})`);
    return randomInt(n);
  },
};

/** Fisher–Yates: every permutation equally likely when `rng` is uniform. */
export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/** One die, 1–6. */
export function rollDie(rng: Rng): Die {
  return (rng.int(6) + 1) as Die;
}
