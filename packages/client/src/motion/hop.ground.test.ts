/** Island plan I-M2: the token's shadow stays on the ground through a hop, and a hop can rise higher. */
import { describe, expect, it } from 'vitest';
import { advanceMotion, finishMotion } from './clock.ts';
import { hopAlong } from './hop.ts';
import { HOP_LIFT_LAST } from './timing.ts';

const cells = [0, 10, 20].map((x) => ({ x, y: 50 }));
const movable = (): { x: number; y: number; scale: { x: number; y: number } } => ({
  x: 0,
  y: 50,
  scale: { x: 1, y: 1 },
});

describe('hop ground and lift (island plan I-M2)', () => {
  it('the ground follows the path on the ground line and shrinks as the token rises', () => {
    const token = movable();
    const ground = movable();
    hopAlong(token, cells, 400, false, 2, undefined, undefined, { ground });
    let minScale = 1;
    for (let t = 0; t < 380; t += 20) {
      advanceMotion(20);
      expect(ground.y).toBe(50);
      expect(ground.x).toBeCloseTo(token.x, 6);
      expect(token.y).toBeLessThanOrEqual(50);
      minScale = Math.min(minScale, ground.scale.x);
    }
    expect(minScale).toBeLessThan(0.75);
    finishMotion();
    expect(ground.x).toBe(20);
    expect(ground.scale.x).toBe(1);
  });

  it('a lift gain raises the hop by that factor', () => {
    const top = (gain: number): number => {
      const token = movable();
      hopAlong(token, cells.slice(0, 2), 400, false, 1, undefined, undefined, { liftGain: gain });
      let highest = 0;
      for (let t = 0; t < 400; t += 10) {
        advanceMotion(10);
        highest = Math.max(highest, 50 - token.y);
      }
      finishMotion();
      return highest;
    };
    expect(top(1)).toBeCloseTo(HOP_LIFT_LAST, 0);
    expect(top(1.5)).toBeCloseTo(1.5 * HOP_LIFT_LAST, 0);
  });

  it('no time: the ground is put on the landing spot at once', () => {
    const token = movable();
    const ground = movable();
    hopAlong(token, cells, 0, false, 2, undefined, undefined, { ground });
    expect(ground).toMatchObject({ x: 20, y: 50, scale: { x: 1, y: 1 } });
  });
});
