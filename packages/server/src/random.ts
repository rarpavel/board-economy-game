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

/**
 * A room's randomness. `die` is only for the scripted source of the e2e server (`e2e-main.ts`), so its dice do not
 * depend on how many other draws came first; production uses `cryptoRng`, which has none.
 */
export interface RoomRng extends Rng {
  readonly die?: () => Die;
}

/** One die, 1–6. */
export function rollDie(rng: RoomRng): Die {
  return rng.die?.() ?? ((rng.int(6) + 1) as Die);
}

/**
 * Scripted randomness for end-to-end tests only (`e2e-main.ts`; never imported by `main.ts`): every draw takes the
 * last option, so shuffles keep their order (the host keeps seat 0 and moves first), and the dice alternate 1, 2, so
 * every roll is 3 and never a double. A client test can then rely on landing on cell 3, a free property.
 */
export function scriptedRng(): RoomRng {
  let k = 0;
  return {
    int(n: number): number {
      if (!Number.isInteger(n) || n < 1) throw new RangeError(`int(${n})`);
      return n - 1;
    },
    die(): Die {
      k += 1;
      return (k % 2 === 1 ? 1 : 2) as Die;
    },
  };
}
