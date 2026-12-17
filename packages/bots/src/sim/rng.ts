/**
 * Seeded integer generator (sfc32) for tests and reproducible simulations. A room never uses it: live randomness
 * comes from crypto.randomInt on the server (AGENTS.md); bots get whatever source the room injects.
 */
import type { Rng } from '../types.ts';

export function seededRng(seed: number): Rng {
  let a = 0x9e3779b9;
  let b = 0x243f6a88;
  let c = 0xb7e15162;
  let d = seed >>> 0;
  const next = (): number => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return t >>> 0;
  };
  for (let i = 0; i < 12; i++) next();
  return {
    int(n: number): number {
      if (!Number.isInteger(n) || n < 1) throw new RangeError(`int(${n})`);
      // Rejection sampling keeps every value equally likely.
      const limit = Math.floor(0x100000000 / n) * n;
      for (;;) {
        const x = next();
        if (x < limit) return x % n;
      }
    },
  };
}

export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}
