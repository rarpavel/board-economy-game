import { describe, expect, it } from 'vitest';
import { ARRIVAL_OUTLINE_MS } from '../motion/timing.ts';
import { BoardEffects } from './effects.ts';

const TILE = [
  { x: 0, y: 0 },
  { x: 40, y: 0 },
  { x: 40, y: 30 },
  { x: 0, y: 30 },
];

describe('arrival outline (island plan I-M6)', () => {
  it('outlines the tile for 600 ms: up, then gone and its object back in the pool', () => {
    expect(ARRIVAL_OUTLINE_MS).toBe(600);
    const fx = new BoardEffects();
    fx.outline(TILE, 0xff0000, 0, ARRIVAL_OUTLINE_MS);
    expect(fx.busy).toBe(true);
    expect(fx.particles).toBe(1);
    const g = fx.layer.children.find((c) => c.visible);
    expect(g).toBeDefined();
    fx.step(120);
    // Peak at the end of the first fifth: fully visible.
    expect(g?.alpha).toBeCloseTo(1, 5);
    fx.step(ARRIVAL_OUTLINE_MS - 120 - 20);
    expect(fx.busy).toBe(true);
    fx.step(40);
    expect(fx.busy).toBe(false);
    expect(fx.particles).toBe(0);
  });

  it('does not grow (no motion beyond a fade) and ignores a degenerate shape', () => {
    const fx = new BoardEffects();
    fx.outline(TILE.slice(0, 2), 0xff0000, 0, ARRIVAL_OUTLINE_MS);
    expect(fx.particles).toBe(0);
    fx.outline(TILE, 0xff0000, 0, ARRIVAL_OUTLINE_MS);
    const g = fx.layer.children.find((c) => c.visible);
    fx.step(400);
    expect(g?.scale.x).toBe(1);
  });

  it('a skip clears it at once', () => {
    const fx = new BoardEffects();
    fx.outline(TILE, 0xff0000, 0, ARRIVAL_OUTLINE_MS);
    fx.clear();
    expect(fx.busy).toBe(false);
    expect(fx.particles).toBe(0);
  });
});
