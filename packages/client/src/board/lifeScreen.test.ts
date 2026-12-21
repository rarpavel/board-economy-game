// @vitest-environment jsdom
import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { foamAlpha, LifeLayer, onScreen, ringPulse, rippleAt, visibleRuns } from './life.ts';
import type { Point } from './path.ts';

const COLORS = { ripple: 0x8899aa, foam: 0xffffff, smoke: 0xffffff, gull: 0x222222 };
const ISLAND: Point[] = [
  { x: 150, y: 100 },
  { x: 450, y: 100 },
  { x: 450, y: 300 },
  { x: 150, y: 300 },
];
/** A ring around the island, its top half behind the island (as the far side's foam is). */
const RING: Point[] = Array.from({ length: 36 }, (_, k) => ({
  x: 300 + 170 * Math.cos((k * Math.PI) / 18),
  y: 230 + 110 * Math.sin((k * Math.PI) / 18),
}));

describe('island life on a phone (re-audit r2 H18)', () => {
  it('sizes come in CSS px on screen, never under their canvas minimum', () => {
    expect(onScreen(14, 0.6, 6)).toBeCloseTo(23.33, 2);
    expect(onScreen(14, 2, 6)).toBe(7);
    expect(onScreen(14, 4, 6)).toBe(6);
    expect(onScreen(14, 0, 6)).toBe(6);
  });

  it('ripples drift as far as asked; foam breathes 0.3 → 0.7 every 3 s; the ring pulses with the breath', () => {
    for (let t = 0; t < 14000; t += 250)
      expect(Math.abs(rippleAt(t, 0, 23).dx)).toBeLessThanOrEqual(23);
    expect(
      Math.max(...[0, 1750, 3500].map((t) => Math.abs(rippleAt(t, 0, 23).dx))),
    ).toBeGreaterThan(20);
    expect(foamAlpha(0)).toBeCloseTo(0.3, 6);
    expect(foamAlpha(1500)).toBeCloseTo(0.7, 6);
    expect(foamAlpha(3000)).toBeCloseTo(0.3, 6);
    expect(ringPulse(0)).toBe(1);
    expect(ringPulse(600)).toBeCloseTo(0.55, 6);
  });

  it('foam lies only where its ring shows past the island', () => {
    const runs = visibleRuns(RING, [ISLAND]);
    expect(runs.length).toBeGreaterThan(0);
    for (const run of runs) {
      for (const p of run) expect(p.x > 150 && p.x < 450 && p.y > 100 && p.y < 300).toBe(false);
    }
    expect(visibleRuns(RING, [])).toHaveLength(1);
    expect(visibleRuns(RING, [RING.map((p) => ({ x: p.x * 3 - 600, y: p.y * 3 - 460 }))])).toEqual(
      [],
    );
  });

  it('a phone-size screen drifts the ripples further on the canvas; the ring rests with the token', () => {
    const life = new LifeLayer();
    life.setWater(ISLAND, 600, 390, 1, COLORS, [ISLAND], RING);
    const [ripple] = life.water.children;
    life.step(1750, false);
    const near = Math.abs(ripple?.x ?? 0);
    life.setScreen(0.6);
    life.step(7000, false);
    expect(Math.abs(ripple?.x ?? 0)).toBeGreaterThan(near * 2);
    const token = new Container();
    const ground = new Container();
    life.setToken(token, ground);
    // 1750 + 7000 + 250 = 9000 ms, the top of a breath (every 1.2 s from 600).
    life.step(250, true);
    expect(token.scale.y).toBeCloseTo(1.08, 6);
    expect(ground.alpha).toBeLessThan(0.7);
    life.rest();
    expect(token.scale.y).toBe(1);
    expect(ground.alpha).toBe(1);
  });
});
