/** `environment.surround: "deep"` (З960): an island on the sea bed; nothing of the surface, and bubbles that rise. */
import { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { drawDeep, waterTones } from './atmosphere.ts';
import { boardIsland } from './boardView.ts';
import { bubblesAt, LifeLayer } from './life.ts';
import type { Point } from './path.ts';

const COLORS = { ripple: 0xffffff, smoke: 0xffffff, gull: 0xffffff };
const ISLAND: Point[] = [
  { x: 150, y: 100 },
  { x: 450, y: 100 },
  { x: 450, y: 300 },
  { x: 150, y: 300 },
];
const deep = (): LifeLayer => {
  const life = new LifeLayer(true);
  life.setWater(ISLAND, 600, 390, 1, COLORS, [ISLAND], ISLAND, false, true);
  return life;
};

describe('the deep around the island', () => {
  it('keeps the light and the bubbles on the canvas, wide or tall: the cached picture does not grow', () => {
    for (const [w, h] of [
      [600, 390],
      [390, 560],
    ] as const) {
      const g = new Graphics();
      drawDeep(
        g,
        boardIsland(w, h),
        w,
        h,
        waterTones(0x2b93bf, 0xf2c3b0, 0xffffff, 0x222222),
        0xffffff,
      );
      const b = g.getLocalBounds();
      expect(b.minX).toBeGreaterThan(-6);
      expect(b.minY).toBeGreaterThan(-6);
      expect(b.maxX).toBeLessThan(w + 6);
      expect(b.maxY).toBeLessThan(h + 6);
    }
  });

  it('the light fades out before the edges: the page around the canvas is plain open water', () => {
    const g = new Graphics();
    const tones = waterTones(0x2b93bf, 0xf2c3b0, 0xffffff, 0x222222);
    drawDeep(g, boardIsland(600, 390), 600, 390, tones, 0xffffff);
    // After the water itself, no fill of the light touches the canvas's edge.
    const lit = g.context.instructions.filter(
      (i) => i.action === 'fill' && i.data.style.color === 0xffffff,
    );
    expect(lit.length).toBeGreaterThan(5);
    for (const i of lit) {
      const b = (
        i.data as { path: { bounds: { minX: number; minY: number; maxX: number; maxY: number } } }
      ).path.bounds;
      expect(b.minX).toBeGreaterThan(5);
      expect(b.minY).toBeGreaterThan(5);
      expect(b.maxX).toBeLessThan(595);
      expect(b.maxY).toBeLessThan(385);
    }
  });

  it('bubbles only rise, and are out of sight when they start again', () => {
    for (const layer of [0, 1] as const) {
      let last = bubblesAt(0, layer, 40);
      for (let t = 33; t < 20_000; t += 33) {
        const now = bubblesAt(t, layer, 40);
        if (now.dy > last.dy) expect(Math.max(now.alpha, last.alpha)).toBeLessThan(0.03);
        last = now;
      }
    }
  });

  it('has no foam and no drift to the sides, and rests where it began', () => {
    const life = deep();
    const [a, b, foam] = life.water.children;
    life.step(2500, true);
    expect([a?.x, b?.x]).toEqual([0, 0]);
    expect(a?.y).not.toBe(0);
    expect((foam as Graphics).context.instructions).toHaveLength(0);
    life.rest();
    expect([a?.y, b?.y]).toEqual([0, 0]);
  });

  it('a fish turns to face its way instead of flapping', () => {
    const life = deep();
    const seen = new Set<number>();
    for (let t = 0; t < 70_000; t += 33) {
      life.step(33, true);
      for (const c of life.sky.children)
        if (c.visible && c.label !== 'life-smoke') {
          seen.add(c.scale.x);
          expect(c.scale.y).toBe(1);
        }
    }
    expect(seen).toEqual(new Set([1, -1]));
  });
});
