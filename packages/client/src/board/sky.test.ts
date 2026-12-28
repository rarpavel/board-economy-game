/** `environment.surround: "sky"` (З550): an island in a starry sky; a pack without it keeps its water as it was. */
import { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { drawSky, drawWater, starSpots, waterTones } from './atmosphere.ts';
import { boardIsland } from './boardView.ts';
import { LifeLayer } from './life.ts';
import type { Point } from './path.ts';

const COLORS = { ripple: 0xffffff, smoke: 0xffffff, gull: 0xffffff };
const ISLAND: Point[] = [
  { x: 150, y: 100 },
  { x: 450, y: 100 },
  { x: 450, y: 300 },
  { x: 150, y: 300 },
];
const strokes = (g: Graphics): number =>
  g.context.instructions.filter((i) => i.action === 'stroke').length;

describe('starry sky around the island', () => {
  it('spreads the stars over the whole canvas, the same on every draw', () => {
    const spots = starSpots(110, 600, 390);
    expect(starSpots(110, 600, 390)).toEqual(spots);
    for (const [x, y] of [
      [0, 0],
      [300, 0],
      [0, 195],
      [300, 195],
    ] as const)
      expect(
        spots.filter((s) => s.x >= x && s.x < x + 300 && s.y >= y && s.y < y + 195).length,
      ).toBeGreaterThan(18);
    expect(new Set(spots.map((s) => s.size))).toEqual(new Set([0, 1, 2]));
  });

  it('has no ripple strokes, and the sea still has them', () => {
    const geo = boardIsland(600, 390);
    const tones = waterTones(0x39407a, 0xe9c6c0, 0xffffff, 0x222222);
    const sky = new Graphics();
    drawSky(sky, geo, 600, 390, tones, 0xffffff);
    const sea = new Graphics();
    drawWater(sea, geo, 600, 390, tones);
    expect(strokes(sky)).toBe(0);
    expect(strokes(sea)).toBeGreaterThan(0);
  });

  it('twinkles in place: the stars change their light and never drift like ripples', () => {
    const life = new LifeLayer();
    life.setWater(ISLAND, 600, 390, 1, COLORS, [ISLAND], ISLAND, true);
    const [a] = life.water.children;
    life.step(300, true);
    const first = a?.alpha;
    life.step(900, true);
    expect(a?.x).toBe(0);
    expect(a?.alpha).not.toBe(first);
  });

  it('a comet turns to face its way instead of flapping', () => {
    const life = new LifeLayer(true);
    life.setWater(ISLAND, 600, 390, 1, COLORS, [ISLAND], ISLAND, true);
    const seen = new Set<number>();
    for (let t = 0; t < 70000; t += 33) {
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
