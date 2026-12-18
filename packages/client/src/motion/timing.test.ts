import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TIMING, hopTotal, type MotionMode } from './timing.ts';

const MODES: readonly MotionMode[] = ['normal', 'fast', 'reduced', 'none'];

describe('timing table = motion prototype v3.1 (#88)', () => {
  it('equals table T of the prototype', () => {
    // Copied from https://claude.ai/artifact/CFBCiXRXducyCpPHi3dFp9 (design-v1/motion/index.html, `const T`).
    expect(TIMING).toEqual({
      normal: { dice: 900, buy: 500, build: 600, rent: 700, card: 400, cam: 420, k: 1 },
      fast: { dice: 300, buy: 200, build: 250, rent: 250, card: 200, cam: 160, k: 0.4 },
      reduced: { dice: 200, buy: 200, build: 200, rent: 200, card: 200, cam: 0, k: 0.6 },
      none: { dice: 0, buy: 0, build: 0, rent: 0, card: 0, cam: 0, k: 0.5 },
    });
  });

  it('hopTotal equals the prototype for n = 1…12 in every mode', () => {
    const prototype = (n: number, mode: MotionMode): number =>
      mode === 'normal'
        ? Math.min(1500, Math.max(500, 350 + 110 * n))
        : mode === 'fast'
          ? Math.min(600, Math.max(200, 140 + 44 * n))
          : 0;
    for (const mode of MODES) {
      for (let n = 1; n <= 12; n++) expect(hopTotal(n, mode)).toBe(prototype(n, mode));
    }
    expect([1, 7, 12].map((n) => hopTotal(n, 'normal'))).toEqual([500, 1120, 1500]);
    expect([1, 7, 12].map((n) => hopTotal(n, 'fast'))).toEqual([200, 448, 600]);
  });

  it('no numeric duration literal in motion/ outside the table', () => {
    const dir = fileURLToPath(new URL('.', import.meta.url));
    const offenders = readdirSync(dir)
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && f !== 'timing.ts')
      .filter((f) => /duration\s*:\s*[\d.]/.test(readFileSync(`${dir}/${f}`, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
