/** Spec §25 З962: the shell of «Ліхтарний риф» breathes and yawns over a pearl that lies still among houses that stand. */
import { describe, expect, it } from 'vitest';
import { lidAt, shellAt } from './reef.ts';

describe('«Ліхтарний риф»', () => {
  it('the lid comes down over the pearl, and the pearl and the hinge do not move', () => {
    expect(shellAt(260, 90, 1, 0).y).toBeGreaterThan(20);
    expect(shellAt(260, 90, 0, 0).y).toBeCloseTo(0);
    for (const [x, y] of [
      [260, 212],
      [240, 190],
      [260, 235],
    ] as const)
      expect(shellAt(x, y, 1, 0).y).toBeCloseTo(0);
  });

  it('a yawn begins and ends with the shell as it was, closes and then opens past it', () => {
    expect(lidAt(0)).toBeCloseTo(0, 2);
    expect(lidAt(1)).toBeCloseTo(0, 2);
    expect(lidAt(0.5)).toBeGreaterThan(0.9);
    expect(lidAt(0.76)).toBeLessThan(-0.2);
  });

  it('the corals sway to both sides, each in its own time', () => {
    const at = (x: number, t: number): number => shellAt(x, 150, 0, t).x;
    expect(at(105, 1600)).toBeGreaterThan(1);
    expect(at(105, 4800)).toBeLessThan(-1);
    expect(at(105, 1600)).not.toBeCloseTo(at(415, 1600), 1);
  });

  it('the sand and the houses do not move', () => {
    for (const x of [100, 260, 410])
      for (const y of [260, 320, 390]) {
        const p = shellAt(x, y, 1, 1600);
        expect(Math.abs(p.x) + Math.abs(p.y)).toBe(0);
      }
  });
});
